import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { BonusHeroCard } from './BonusHeroCard';
import { QuickActionsBar } from './QuickActionsBar';
import { MarketFrequencyAlerts } from './MarketFrequencyAlerts';
import { BottomNav } from './BottomNav';
import { MarketSelectionModal } from './MarketSelectionModal';
import { MarketDetailModal } from './MarketDetailModal';
import { ProductCalculator } from './ProductCalculator';
import { ProductActionSelector } from './ProductActionSelector';
import { NaraIncentiveModal } from './NaraIncentiveModal';
import { VorverkaufModal } from './VorverkaufModal';
import { TourPage } from './TourPage';
import { MarketVisitPage } from './MarketVisitPage';
import { DeferredQuestionnairePage } from './DeferredQuestionnairePage';
import type { GLHistoryRun } from '../../services/fragebogenService';
import { Header } from './Header';
import { ChatBubble } from './ChatBubble';
import { PreorderNotification } from './PreorderNotification';
import { VorbestellerModal } from './VorbestellerModal';
import { ZusatzZeiterfassungModal } from './ZusatzZeiterfassungModal';
import { ZeiterfassungVerlaufModal } from './ZeiterfassungVerlaufModal';
import { DayTrackingButton } from './DayTrackingButton';
import { DayTrackingModal } from './DayTrackingModal';
import { dayTrackingService, type DayTracking, type DayTrackingStatus, type DaySummary, type VehicleUsage } from '../../services/dayTrackingService';
import { StatisticsContent } from './StatisticsContent';
import { VorbestellerHistoryPage } from './VorbestellerHistoryPage';
import { FragebogenAmpelPage } from './FragebogenAmpelPage';
import { ProfilePage } from './ProfilePage';
import { AdminPanel } from '../admin/AdminPanel';
import { BugReportModal } from './BugReportModal';
import { VorgemerktModal } from './VorgemerktModal';
import { OnboardingModal } from './OnboardingModal';
import { MarketsVisitedModal } from './MarketsVisitedModal';
import { WochenCheckModal } from './WochenCheckModal';
import { DevPanel } from './DevPanel';
import Aurora from './Aurora';
import { produktersatzService } from '../../services/produktersatzService';
import fragebogenService from '../../services/fragebogenService';
import { getActiveVisit, clearActiveVisit, updateActiveVisit, updatePendingSync, type PersistedVisit } from '../../services/visitPersistence';
import type { GLDashboard, NavigationTab, GLProfile, Bonuses, MarketFrequencyAlert } from '../../types/gl-types';
import type { TourRoute, Market } from '../../types/market-types';
import { allMarkets as mockMarkets } from '../../data/marketsData';
import { mockProfileData } from '../../data/mockData';
import { useResponsive } from '../../hooks/useResponsive';
import { useAuth } from '../../contexts/AuthContext';
import { gebietsleiterService } from '../../services/gebietsleiterService';
import { marketService } from '../../services/marketService';
import { API_BASE_URL } from '../../config/database';
import { wochenCheckService } from '../../services/wochenCheckService';
import styles from './Dashboard.module.css';

interface DashboardProps {
  data: GLDashboard;
}

type DayTrackingModalMode = 'start' | 'end' | 'force_close' | 'km_pending' | 'close_previous' | 'vehicle';
type DaySummaryPreview = Pick<DaySummary, 'totalFahrzeit' | 'totalBesuchszeit' | 'marketsVisited' | 'lastEntry'>;

const formatKmForMessage = (value: unknown): string => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed).toLocaleString('de-AT') : '';
};

const buildEndDayErrorMessage = (error: any, closingDay: DayTracking | null): string => {
  const backendMessage = error?.message || 'Fehler beim Beenden des Tages';
  const startKm = closingDay?.km_stand_start;
  const startKmText = formatKmForMessage(startKm);

  if (error?.code === 'KM_END_BEFORE_START' && startKmText) {
    return `Der End-KM-Stand muss mindestens ${startKmText} km sein. Bitte gib den Kilometerstand nach der Heimfahrt ein.`;
  }

  if (error?.code === 'KM_END_REQUIRED') {
    return startKmText
      ? `Bitte gib den End-KM-Stand ein. Er muss mindestens ${startKmText} km sein.`
      : 'Bitte gib den End-KM-Stand ein.';
  }

  if (error?.code === 'KM_START_REQUIRED') {
    return 'Bitte trage zuerst den Start-KM-Stand nach. Danach kannst du den Tag beenden.';
  }

  return backendMessage;
};

export const Dashboard: React.FC<DashboardProps> = ({ data }) => {
  const [activeTab, setActiveTab] = useState<NavigationTab>(() => {
    const saved = sessionStorage.getItem('gl_active_tab');
    if (saved && ['dashboard', 'statistics', 'fragebogen', 'vorbesteller', 'profile'].includes(saved)) {
      return saved as NavigationTab;
    }
    return 'dashboard';
  });
  const [isMarketModalOpen, setIsMarketModalOpen] = useState(false);
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);
  const [isActionSelectorOpen, setIsActionSelectorOpen] = useState(false);
  const [isNaraIncentiveOpen, setIsNaraIncentiveOpen] = useState(false);
  const [isVorverkaufOpen, setIsVorverkaufOpen] = useState(false);
  const [isVorbestellerOpen, setIsVorbestellerOpen] = useState(false);
  const [isBugReportOpen, setIsBugReportOpen] = useState(false);
  const [isVorgemerktOpen, setIsVorgemerktOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [isZusatzZeiterfassungOpen, setIsZusatzZeiterfassungOpen] = useState(false);
  const [isZeiterfassungVerlaufOpen, setIsZeiterfassungVerlaufOpen] = useState(false);
  const [isMarketsVisitedOpen, setIsMarketsVisitedOpen] = useState(false);
  const [isWochenCheckOpen, setIsWochenCheckOpen] = useState(false);
  const [pendingProdukttauschCount, setPendingProdukttauschCount] = useState(0);
  
  // Day tracking state
  const [isDayTrackingModalOpen, setIsDayTrackingModalOpen] = useState(false);
  const [dayTrackingStatus, setDayTrackingStatus] = useState<DayTrackingStatus>('not_started');
  const [dayTrackingModalMode, setDayTrackingModalMode] = useState<DayTrackingModalMode>('start');
  const [currentDayTracking, setCurrentDayTracking] = useState<DayTracking | null>(null);
  const [pendingClosureDay, setPendingClosureDay] = useState<DayTracking | null>(null);
  const [daySummary, setDaySummary] = useState<DaySummaryPreview | undefined>(undefined);
  const [dayTrackingError, setDayTrackingError] = useState<string | null>(null);
  const [selectedMarket, setSelectedMarket] = useState<Market | null>(null);
  const [activeTour, setActiveTour] = useState<TourRoute | null>(null);
  const [activeVisit, setActiveVisit] = useState<{
    market: Market;
    modules: any[];
    fragebogenId?: string;
    fragebogenIds?: string[];
    zeiterfassungActive: boolean;
    resumeData?: PersistedVisit;
  } | null>(null);
  const [resumingQuestionnaire, setResumingQuestionnaire] = useState<GLHistoryRun | null>(null);
  const [notificationTrigger, setNotificationTrigger] = useState(0);
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
  const [glProfileData, setGlProfileData] = useState<any>(null);
  const [realMarkets, setRealMarkets] = useState<Market[]>([]);
  const [realBonuses, setRealBonuses] = useState<Bonuses | null>(null);
  const [realAlerts, setRealAlerts] = useState<MarketFrequencyAlert[]>([]);
  const [alertsLoading, setAlertsLoading] = useState(true);
  const [alertsError, setAlertsError] = useState<string | null>(null);
  const [alertsRetryCount, setAlertsRetryCount] = useState(0);
  const { isMobile } = useResponsive();
  const { logout, user } = useAuth();

  // Listen for dev panel Wochen-Check trigger
  useEffect(() => {
    const handler = () => setIsWochenCheckOpen(true);
    window.addEventListener('dev:openWochenCheck', handler);
    return () => window.removeEventListener('dev:openWochenCheck', handler);
  }, []);

  // Auto-open Wochen-Check if last week is unconfirmed and has entries
  useEffect(() => {
    if (!user?.id) return;
    const checkWochenCheck = async () => {
      try {
        const now = new Date();
        const day = now.getDay();
        const mondayOffset = day === 0 ? -6 : 1 - day;
        const thisMonday = new Date(now);
        thisMonday.setDate(now.getDate() + mondayOffset);
        thisMonday.setHours(0, 0, 0, 0);
        const lastMonday = new Date(thisMonday);
        lastMonday.setDate(thisMonday.getDate() - 7);
        const lastSunday = new Date(lastMonday);
        lastSunday.setDate(lastMonday.getDate() + 6);
        const fmt = (d: Date) => `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}-${d.getDate().toString().padStart(2, '0')}`;
        const weekStartDate = fmt(lastMonday);
        const weekEndDate = fmt(lastSunday);

        const confirmed = await wochenCheckService.isWeekConfirmed(user.id, weekStartDate);
        if (confirmed) return;

        const [zeitRes, zusatzRes] = await Promise.all([
          fragebogenService.zeiterfassung.getByGL(user.id),
          fetch(`${API_BASE_URL}/fragebogen/zusatz-zeiterfassung/${user.id}`).then(r => r.ok ? r.json() : []),
        ]);
        const hasMarketEntries = (zeitRes || []).some((e: any) => {
          const d = e.created_at?.split('T')[0];
          return d && d >= weekStartDate && d <= weekEndDate;
        });
        const hasZusatzEntries = (zusatzRes || []).some((e: any) => {
          return e.entry_date && e.entry_date >= weekStartDate && e.entry_date <= weekEndDate;
        });

        if (hasMarketEntries || hasZusatzEntries) {
          setIsWochenCheckOpen(true);
        }
      } catch (err) {
        console.error('Wochen-Check auto-open failed:', err);
      }
    };
    checkWochenCheck();
  }, [user?.id]);

  // Fetch GL profile data on mount
  useEffect(() => {
    const fetchGLProfile = async () => {
      if (user?.id) {
        try {
          const glData = await gebietsleiterService.getGebietsleiterById(user.id);
          setGlProfileData(glData);
        } catch (error) {
          console.error('Error fetching GL profile:', error);
        }
      }
    };
    fetchGLProfile();
  }, [user?.id]);

  // Fetch pending Produkttausch count
  const fetchPendingCount = async () => {
    if (user?.id) {
      try {
        const entries = await produktersatzService.getPendingEntries(user.id);
        setPendingProdukttauschCount(entries.length);
      } catch (error) {
        console.error('Error fetching pending count:', error);
      }
    }
  };

  useEffect(() => {
    fetchPendingCount();
  }, [user?.id]);

  // Check onboarding status on mount
  useEffect(() => {
    const checkOnboarding = async () => {
      if (!user?.id) return;
      
      try {
        const response = await fetch(`${API_BASE_URL}/gebietsleiter/${user.id}/onboarding/produkttausch-v1`);
        if (response.ok) {
          const data = await response.json();
          if (!data.hasRead) {
            setIsOnboardingOpen(true);
          }
        }
      } catch (error) {
        console.error('Error checking onboarding status:', error);
      }
    };
    
    checkOnboarding();
  }, [user?.id]);

  // Handle onboarding completion
  const handleOnboardingComplete = async () => {
    if (!user?.id) return;
    
    try {
      await fetch(`${API_BASE_URL}/gebietsleiter/${user.id}/onboarding/produkttausch-v1`, {
        method: 'POST'
      });
    } catch (error) {
      console.error('Error marking onboarding as read:', error);
    }
    
    setIsOnboardingOpen(false);
  };

  // Auto-resume incomplete visit from localStorage
  useEffect(() => {
    const persisted = getActiveVisit();
    const hasQuestionnaireDraft = !!persisted?.questionnaireAnswers
      && Object.keys(persisted.questionnaireAnswers).length > 0;
    if (!persisted || (!persisted.besuchszeitVon && !hasQuestionnaireDraft)) return;

    const markets = realMarkets.length > 0 ? realMarkets : mockMarkets;
    const market = markets.find((m: Market) => m.id === persisted.marketId);
    if (!market) return;

    setActiveVisit({
      market,
      modules: persisted.modules || [],
      fragebogenIds: persisted.fragebogenIds || [],
      zeiterfassungActive: true,
      resumeData: persisted
    });
  }, [realMarkets]);

  // Retry pending syncs when coming back online
  useEffect(() => {
    const syncPending = async () => {
      const persisted = getActiveVisit();
      if (!persisted || !user?.id) return;

      if (persisted.pendingSync.create && !persisted.submissionId) {
        try {
          const result = await fragebogenService.zeiterfassung.submit({
            gebietsleiter_id: user.id,
            market_id: persisted.marketId,
            besuchszeit_von: persisted.besuchszeitVon,
            besuchszeit_bis: persisted.besuchszeitBis || undefined
          });
          updateActiveVisit({ submissionId: result.id });
          updatePendingSync({ create: false, von: false, bis: false });
        } catch { /* still offline */ }
        return;
      }

      if (!persisted.submissionId) return;

      if (persisted.pendingSync.von || persisted.pendingSync.bis) {
        try {
          const patch: Record<string, string> = {};
          if (persisted.pendingSync.von) patch.besuchszeit_von = persisted.besuchszeitVon;
          if (persisted.pendingSync.bis && persisted.besuchszeitBis) patch.besuchszeit_bis = persisted.besuchszeitBis;
          await fragebogenService.zeiterfassung.update(persisted.submissionId, patch);
          updatePendingSync({ von: false, bis: false });
        } catch { /* still offline */ }
      }

      if (persisted.pendingSync.final) {
        try {
          await fragebogenService.zeiterfassung.update(persisted.submissionId, {
            besuchszeit_von: persisted.besuchszeitVon,
            besuchszeit_bis: persisted.besuchszeitBis || undefined,
            kommentar: persisted.kommentar,
            food_prozent: persisted.foodProzent
          });
          clearActiveVisit();
        } catch { /* still offline */ }
      }
    };

    window.addEventListener('online', syncPending);
    syncPending();

    return () => window.removeEventListener('online', syncPending);
  }, [user?.id]);

  const openPendingClosureIfNeeded = useCallback(async (glId: string): Promise<boolean> => {
    const pendingDay = await dayTrackingService.getPendingClosure(glId);
    if (!pendingDay) {
      setPendingClosureDay(null);
      return false;
    }

    setDaySummary(undefined);
    setPendingClosureDay(pendingDay);
    setCurrentDayTracking(null);
    setDayTrackingStatus('active');
    try {
      const summary = await dayTrackingService.getDaySummary(glId, pendingDay.tracking_date);
      setDaySummary({
        totalFahrzeit: dayTrackingService.formatInterval(summary.totalFahrzeit),
        totalBesuchszeit: dayTrackingService.formatInterval(summary.totalBesuchszeit),
        marketsVisited: summary.marketsVisited,
        lastEntry: summary.lastEntry || null
      });
    } catch (summaryError) {
      console.error('Error loading pending day summary:', summaryError);
    }
    setDayTrackingError(null);
    setDayTrackingModalMode('close_previous');
    setIsDayTrackingModalOpen(true);
    return true;
  }, []);

  // Load day tracking status on mount
  useEffect(() => {
    const loadDayTrackingStatus = async () => {
      if (!user?.id) return;
      
      try {
        const openedPendingClosure = await openPendingClosureIfNeeded(user.id);
        if (openedPendingClosure) {
          return;
        }

        setPendingClosureDay(null);
        const status = await dayTrackingService.getStatus(user.id);
        if (status) {
          setCurrentDayTracking(status);
          setDayTrackingStatus(status.status as DayTrackingStatus);
          // If day is active, prepare summary for end modal
          if (status.status === 'active') {
            const summary = await dayTrackingService.getDaySummary(user.id);
            setDaySummary({
              totalFahrzeit: dayTrackingService.formatInterval(summary.totalFahrzeit),
              totalBesuchszeit: dayTrackingService.formatInterval(summary.totalBesuchszeit),
              marketsVisited: summary.marketsVisited,
              lastEntry: summary.lastEntry || null
            });
            // If km_stand_start is missing, open the KM pending reminder
            if (status.km_stand_start === null && status.vehicle_usage !== 'without_car') {
              setDayTrackingError(null);
              setDayTrackingModalMode(status.vehicle_usage === 'undecided' ? 'vehicle' : 'km_pending');
              setIsDayTrackingModalOpen(true);
            }
          }
        } else {
          setCurrentDayTracking(null);
          setDayTrackingStatus('not_started');
        }
      } catch (error) {
        console.error('Error loading day tracking status:', error);
        setCurrentDayTracking(null);
        setDayTrackingStatus('not_started');
      }
    };
    
    loadDayTrackingStatus();
  }, [user?.id, openPendingClosureIfNeeded]);

  // Check for 9 PM force close
  useEffect(() => {
    const checkForceClose = () => {
      const now = new Date();
      if (now.getHours() >= 21 && dayTrackingStatus === 'active') {
        setDayTrackingModalMode('force_close');
        setIsDayTrackingModalOpen(true);
      }
    };
    
    // Check every minute
    const interval = setInterval(checkForceClose, 60000);
    // Initial check
    checkForceClose();
    
    return () => clearInterval(interval);
  }, [dayTrackingStatus]);

  const handleDayTrackingClick = async () => {
    if (pendingClosureDay) {
      setDayTrackingError(null);
      setDayTrackingModalMode('close_previous');
      setIsDayTrackingModalOpen(true);
      return;
    }

    if (dayTrackingStatus === 'active') {
      // Show end modal
      if (user?.id) {
        try {
          const summary = await dayTrackingService.getDaySummary(user.id);
          setDaySummary({
            totalFahrzeit: dayTrackingService.formatInterval(summary.totalFahrzeit),
            totalBesuchszeit: dayTrackingService.formatInterval(summary.totalBesuchszeit),
            marketsVisited: summary.marketsVisited,
            lastEntry: summary.lastEntry || null
          });
        } catch (error) {
          console.error('Error loading summary:', error);
          setDaySummary(undefined);
        }
      }
      setDayTrackingError(null);
      setDayTrackingModalMode('end');
    } else {
      // Show start modal
      setDayTrackingError(null);
      setDayTrackingModalMode('start');
    }
    setIsDayTrackingModalOpen(true);
  };

  // Handle start day
  const handleStartDay = async (skipFahrzeit: boolean, kmStandStart?: string, vehicleUsage: VehicleUsage = 'undecided', selectedStartTime?: string) => {
    if (!user?.id) {
      console.error('❌ handleStartDay: No user ID available');
      return;
    }
    
    try {
      const now = new Date();
      const startTime = selectedStartTime || `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
      const startedDay = await dayTrackingService.startDay(user.id, { skipFahrzeit, startTime, kmStandStart, vehicleUsage });
      setCurrentDayTracking(startedDay);
      setPendingClosureDay(null);
      setDayTrackingStatus('active');
      setIsDayTrackingModalOpen(false);
      // If KM was skipped, the km_pending reminder will show on next reload automatically
      // (km_stand_start will be null in DB, so init check will catch it)
    } catch (error: any) {
      console.error('❌ Error starting day:', error);
      alert('Fehler beim Starten des Tages: ' + (error?.message || 'Unknown error'));
    }
  };

  const handleVehicleUsage = async (usage: VehicleUsage) => {
    const day = dayTrackingModalMode === 'close_previous' ? pendingClosureDay : currentDayTracking;
    if (!user?.id || !day) throw new Error('Bitte Tagesdaten neu laden.');
    const updated = await dayTrackingService.setVehicleUsage(user.id, day, usage);
    if (dayTrackingModalMode === 'close_previous') setPendingClosureDay(updated);
    else setCurrentDayTracking(updated);
    if (dayTrackingModalMode === 'vehicle') {
      if (usage === 'with_car' && updated.km_stand_start == null) setDayTrackingModalMode('km_pending');
      else setIsDayTrackingModalOpen(false);
    }
  };

  const handleSubmitPendingKm = async (km: string) => {
    if (!user?.id) return;
    try {
      const updatedDay = await dayTrackingService.updateKmStandStart(user.id, km);
      setCurrentDayTracking(updatedDay);
      setIsDayTrackingModalOpen(false);
    } catch (error) {
      console.error('Error submitting pending KM stand:', error);
      alert('Fehler beim Speichern des KM-Stands');
    }
  };

  const handleEndDay = async (endTime: string, kmStandEnd?: string, kmStandStart?: string) => {
    if (!user?.id) return;
    
    try {
      setDayTrackingError(null);
      const closingPreviousDay = dayTrackingModalMode === 'close_previous';
      const endedDay = await dayTrackingService.endDay(user.id, { 
        endTime, 
        forceClose: dayTrackingModalMode === 'force_close' || closingPreviousDay,
        date: closingPreviousDay ? pendingClosureDay?.tracking_date : undefined,
        kmStandStart,
        kmStandEnd
      });
      setIsDayTrackingModalOpen(false);
      setPendingClosureDay(null);

      if (closingPreviousDay) {
        const openedNextPendingClosure = await openPendingClosureIfNeeded(user.id);
        if (openedNextPendingClosure) {
          return;
        }

        const todayStatus = await dayTrackingService.getStatus(user.id);
        setCurrentDayTracking(todayStatus);
        setDayTrackingStatus((todayStatus?.status as DayTrackingStatus) || 'not_started');
      } else {
        setCurrentDayTracking(endedDay);
        setDayTrackingStatus('completed');
      }
    } catch (error) {
      console.error('Error ending day:', error);
      const closingPreviousDay = dayTrackingModalMode === 'close_previous';
      const closingDay = closingPreviousDay ? pendingClosureDay : currentDayTracking;
      setDayTrackingError(buildEndDayErrorMessage(error, closingDay));
    }
  };

  // Fetch real markets from database (only for current GL)
  useEffect(() => {
    const fetchMarkets = async () => {
      if (!user?.id) return;
      
      try {
        const dbMarkets = await marketService.getAllMarkets();
        const activeMarkets = dbMarkets.filter(m => m.isActive !== false);
        const glMarkets = activeMarkets.filter(m => m.gebietsleiter === user.id);
        const markets: Market[] = glMarkets.map(m => ({
          id: m.id,
          name: m.name,
          address: m.address,
          city: m.city,
          postalCode: m.postalCode,
          chain: m.chain || '',
          frequency: m.frequency || 12,
          currentVisits: m.currentVisits || 0,
          lastVisitDate: m.lastVisitDate || '',
          isCompleted: m.isCompleted || false,
          gebietsleiter: m.gebietsleiter,
        }));
        setRealMarkets(markets);
      } catch (error) {
        console.error('Error fetching markets:', error);
        setRealMarkets([]); // Empty array on error
      }
    };
    fetchMarkets();
  }, [user?.id]);

  // Fetch real dashboard stats
  useEffect(() => {
    const fetchDashboardStats = async () => {
      if (!user?.id) return;
      
      try {
        const response = await fetch(`${API_BASE_URL}/gebietsleiter/${user.id}/dashboard-stats`);
        if (response.ok) {
          const stats = await response.json();
          setRealBonuses({
            yearTotal: stats.yearTotal || 0,
            percentageChange: stats.percentageChange || 0,
            sellIns: stats.vorverkaufCount || 0,
            preOrders: stats.vorbestellungCount || 0,
            marketsVisited: {
              current: stats.marketsVisited || 0,
              target: stats.totalMarkets || 0
            }
          });
        }
      } catch (error) {
        console.error('Error fetching dashboard stats:', error);
      }
    };
    fetchDashboardStats();
  }, [user?.id]);

  // Fetch suggested markets with smart priority scoring
  useEffect(() => {
    const controller = new AbortController();
    setRealAlerts([]);
    setAlertsError(null);
    setAlertsLoading(Boolean(user?.id));

    const fetchSuggestedMarkets = async () => {
      if (!user?.id) return;
      
      try {
        const response = await fetch(`${API_BASE_URL}/gebietsleiter/${user.id}/suggested-markets`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`Suggested markets request failed: ${response.status}`);
        }
        const suggestions = await response.json();
        if (!Array.isArray(suggestions)) {
          throw new Error('Invalid suggested markets response');
        }
        if (controller.signal.aborted) return;
        setRealAlerts(suggestions.map((s: any) => ({
          marketId: s.marketId,
          name: s.name,
          address: s.address,
          visits: s.visits,
          status: s.status,
          lastVisitWeeks: s.lastVisitWeeks,
          priorityReason: s.priorityReason || 'Regelmäßiger Besuch',
          priorityScore: s.priorityScore || 0
        })));
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error('Error fetching suggested markets:', error);
        setAlertsError('Marktvorschläge konnten nicht geladen werden.');
      } finally {
        if (!controller.signal.aborted) setAlertsLoading(false);
      }
    };
    fetchSuggestedMarkets();
    return () => controller.abort();
  }, [user?.id, alertsRetryCount]);

  // Fetch real profile stats
  const [profileStats, setProfileStats] = useState<any>(null);
  
  useEffect(() => {
    const fetchProfileStats = async () => {
      if (!user?.id) return;
      try {
        const response = await fetch(`${API_BASE_URL}/gebietsleiter/${user.id}/profile-stats`);
        if (response.ok) {
          const stats = await response.json();
          setProfileStats(stats);
        }
      } catch (error) {
        console.error('Error fetching profile stats:', error);
      }
    };
    fetchProfileStats();
  }, [user?.id]);

  // Build profile data from GL data or use mock as fallback
  const profileData: GLProfile = useMemo(() => {
    if (glProfileData) {
      return {
        ...mockProfileData, // Keep some mock fields (mostVisitedMarket, topMarkets)
        id: glProfileData.id,
        name: glProfileData.name,
        address: glProfileData.address,
        postalCode: glProfileData.postal_code,
        city: glProfileData.city,
        phone: glProfileData.phone,
        email: glProfileData.email,
        profilePictureUrl: glProfileData.profile_picture_url,
        createdAt: glProfileData.created_at,
        // Real stats from backend
        monthlyVisits: profileStats?.monthlyVisits ?? mockProfileData.monthlyVisits,
        totalMarkets: profileStats?.totalMarkets ?? mockProfileData.totalMarkets,
        sellInSuccessRate: profileStats?.sellInSuccessRate ?? mockProfileData.sellInSuccessRate,
        monthChangePercent: profileStats?.monthChangePercent,
        sellInChangePercent: profileStats?.sellInChangePercent,
        mostVisitedMarket: profileStats?.mostVisitedMarket ?? mockProfileData.mostVisitedMarket,
        vorverkaufeCount: profileStats?.vorverkaufeCount ?? 0,
        vorbestellerCount: profileStats?.vorbestellerCount ?? 0,
        produkttauschCount: profileStats?.produkttauschCount ?? 0,
        topMarkets: profileStats?.topMarkets ?? mockProfileData.topMarkets,
      };
    }
    return mockProfileData;
  }, [glProfileData, profileStats]);

  const dayTrackingModalContext = useMemo(() => {
    const modalDay = dayTrackingModalMode === 'close_previous' ? pendingClosureDay : currentDayTracking;
    if (!modalDay) return undefined;

    return {
      date: modalDay.tracking_date,
      startTime: modalDay.day_start_time,
      startKm: modalDay.km_stand_start,
      lastEntry: daySummary?.lastEntry || null
    };
  }, [currentDayTracking, dayTrackingModalMode, daySummary?.lastEntry, pendingClosureDay]);

  const handleLogout = () => {
    logout();
  };

  // Admin Panel keyboard shortcut DISABLED - admin access via separate login only
  // useEffect(() => {
  //   const handleKeyDown = (event: KeyboardEvent) => {
  //     if (event.ctrlKey && event.altKey && (event.key === 'a' || event.key === 'A')) {
  //       event.preventDefault();
  //       console.log('Admin panel toggle');
  //       setIsAdminPanelOpen(prev => {
  //         console.log('Opening admin panel:', !prev);
  //         return !prev;
  //       });
  //     }
  //   };
  //   window.addEventListener('keydown', handleKeyDown);
  //   return () => {
  //     window.removeEventListener('keydown', handleKeyDown);
  //   };
  // }, []);

  const handleBonusClick = () => {
    console.log('Navigate to bonus details');
    // TODO: Implement navigation
  };

  const handleStartVisit = () => {
    setIsMarketModalOpen(true);
  };

  const visitStartInFlightRef = useRef(false);

  const loadWithRetry = async <T,>(load: () => Promise<T>, attempts = 2): Promise<T> => {
    let lastError: unknown;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        return await load();
      } catch (error) {
        lastError = error;
        if (attempt + 1 < attempts) {
          await new Promise(resolve => window.setTimeout(resolve, 400));
        }
      }
    }
    throw lastError;
  };

  const handleStartSingleVisit = async (marketId: string) => {
    if (visitStartInFlightRef.current) return;
    console.log('Start visit for market:', marketId);
    
    // Find the market
    const markets = realMarkets.length > 0 ? realMarkets : mockMarkets;
    const market = markets.find((m: Market) => m.id === marketId);
    if (!market) {
      console.error('Market not found:', marketId);
      return;
    }

    if (!navigator.onLine) {
      alert('Keine Internetverbindung. Bitte verbinde dich mit dem Internet und versuche es erneut.');
      return;
    }

    visitStartInFlightRef.current = true;
    
    // Fetch active fragebogen for this market
    try {
      const allFragebogen = await loadWithRetry(
        () => fragebogenService.fragebogen.getAll({ status: 'active' })
      );
      
      // Find all active fragebogen assigned to this market
      const marketFragebogen = allFragebogen
        .filter((f: any) =>
        f.market_ids && f.market_ids.includes(marketId)
        )
        .sort((a: any, b: any) => {
          const dateA = new Date(a.start_date || '1970-01-01').getTime();
          const dateB = new Date(b.start_date || '1970-01-01').getTime();
          if (dateA !== dateB) return dateA - dateB;
          return String(a.name || '').localeCompare(String(b.name || ''), 'de');
        });

      let openMarketFragebogen = marketFragebogen;
      if (marketFragebogen.length > 0 && user?.id) {
        try {
          const completedMap = await loadWithRetry(
            () => fragebogenService.responses.getCompletedMap({
              gebietsleiter_id: user.id,
              market_id: marketId,
              fragebogen_ids: marketFragebogen.map((f: any) => f.id)
            })
          );
          const completedSet = new Set(completedMap.completed_fragebogen_ids || []);
          const deferredRuns = await fragebogenService.responses.getDeferredForMarket(marketId);
          const deferredSet = new Set(deferredRuns.filter(run => run.status === 'in_progress').map(run => run.fragebogen_id));
          // A repeat visit must not relink or recreate an earlier deferred run.
          // It remains resumable from the original visit in the history.
          openMarketFragebogen = marketFragebogen.filter((f: any) => !completedSet.has(f.id) && !deferredSet.has(f.id));
        } catch (completionError) {
          console.error('Could not fetch completed fragebogen map:', completionError);
          alert('Fragebogen-Pruefung fehlgeschlagen. Bitte erneut versuchen.');
          return;
        }
      }

      if (openMarketFragebogen.length > 0) {
        const fullFragebogenList = await Promise.all(
          openMarketFragebogen.map((f: any) =>
            loadWithRetry(() => fragebogenService.fragebogen.getById(f.id))
          )
        );
        const incompleteFragebogen = fullFragebogenList.find((fullFragebogen: any) =>
          !Array.isArray(fullFragebogen.modules)
          || !fullFragebogen.modules.some((fm: any) =>
            Array.isArray(fm.module?.questions) && fm.module.questions.length > 0
          )
        );
        if (incompleteFragebogen) {
          throw new Error(`Fragebogen ${incompleteFragebogen.id} enthält keine vollständig geladenen Fragen.`);
        }

        // Flatten all modules across assigned fragebogen while carrying hidden
        // source metadata for per-fragebogen response routing.
        const modules = fullFragebogenList.flatMap((fullFragebogen: any) =>
          (fullFragebogen.modules || []).map((fm: any, moduleIndex: number) => ({
            id: fm.module?.id || fm.id,
            name: fm.module?.name || 'Modul',
            fragebogenId: fullFragebogen.id,
            fragebogenName: fullFragebogen.name,
            moduleInstanceId: `${fullFragebogen.id}:${fm.module?.id || fm.id}:${moduleIndex}`,
            rules: Array.isArray(fm.module?.rules) ? fm.module.rules : [],
            questions: (fm.module?.questions || []).map((q: any, questionIndex: number) => ({
              id: q.question?.id || q.id,
              localId: q.local_id || `local-${questionIndex + 1}`,
              type: q.question?.type || 'open_text',
              questionText: q.question?.question_text || '',
              instruction: q.question?.instruction,
              required: q.required || false,
              options: q.question?.options,
              likertScale: q.question?.likert_scale,
              matrixRows: q.question?.matrix_config?.rows,
              matrixColumns: q.question?.matrix_config?.columns,
              numericConstraints: q.question?.numeric_constraints,
              sliderConfig: q.question?.slider_config,
              images: Array.isArray(q.question?.images) ? q.question.images : [],
              questionInstanceId: `${fullFragebogen.id}:${fm.module?.id || fm.id}:${q.question?.id || q.id}:${questionIndex}`
            }))
          }))
        );
        
        console.log(
          'Starting visit with fragebogen:',
          fullFragebogenList.map((f: any) => f.name).join(', '),
          'modules:',
          modules.length
        );
        
        setActiveVisit({
          market,
          modules,
          fragebogenId: fullFragebogenList[0]?.id,
          fragebogenIds: fullFragebogenList.map((f: any) => f.id),
          zeiterfassungActive: true // Always enable zeiterfassung
        });
        setIsMarketModalOpen(false);
      } else {
        console.log('No active fragebogen found for this market');
        // Still start the visit but without a fragebogen
        setActiveVisit({
          market,
          modules: [],
          zeiterfassungActive: true
        });
        setIsMarketModalOpen(false);
      }
    } catch (error) {
      console.error('Error fetching fragebogen:', error);
      alert('Fragebögen konnten nicht vollständig geladen werden. Der Marktbesuch wurde nicht gestartet. Bitte prüfe deine Internetverbindung und versuche es erneut.');
    } finally {
      visitStartInFlightRef.current = false;
    }
  };

  const handleStartTour = (route: TourRoute) => {
    console.log('Start tour with route:', route);
    setActiveTour(route);
  };

  const handleVorverkauf = () => {
    setIsVorverkaufOpen(true);
  };

  const handleVorbestellung = () => {
    console.log('Open Vorbestellung form');
    setIsVorbestellerOpen(true);
  };

  const handleCalculator = () => {
    setIsActionSelectorOpen(true);
  };

  const handleViewAllFrequencies = () => {
    console.log('View all market frequencies');
    // TODO: Navigate to markets page with filter
  };

  const handleMarketClick = (marketId: string) => {
    const markets = realMarkets.length > 0 ? realMarkets : mockMarkets;
    const market = markets.find((m: Market) => m.id === marketId);
    if (market) {
      setSelectedMarket(market);
    }
  };

  const handleStartMarketVisit = async (marketId: string) => {
    setSelectedMarket(null);
    await handleStartSingleVisit(marketId);
  };

  const handleTabChange = (tab: NavigationTab) => {
    setActiveTab(tab);
    sessionStorage.setItem('gl_active_tab', tab);
  };

  const handleProfileClick = () => {
    setActiveTab('profile');
  };

  const _handleNotificationClick = () => {
    setNotificationTrigger(prev => prev + 1);
  };
  void _handleNotificationClick; // Reserved for future use

  // If there's an active market visit, show the MarketVisitPage
  if (resumingQuestionnaire) {
    return <DeferredQuestionnairePage key={resumingQuestionnaire.id} run={resumingQuestionnaire}
      onClose={() => setResumingQuestionnaire(null)} />;
  }
  if (activeVisit) {
    return (
      <>
        <MarketVisitPage
          market={activeVisit.market}
          modules={activeVisit.modules}
          fragebogenId={activeVisit.fragebogenId}
          fragebogenIds={activeVisit.fragebogenIds}
          zeiterfassungActive={activeVisit.zeiterfassungActive}
          resumeData={activeVisit.resumeData}
          onClose={() => setActiveVisit(null)}
          onComplete={async (answers: Record<string, any>) => {
            console.log('Visit completed with answers:', answers);
            
            const existingId = answers.submissionId as string | null;
            if (answers.zeiterfassung && user?.id && !existingId) {
              try {
                const zeitData = answers.zeiterfassung as any;
                await fragebogenService.zeiterfassung.submit({
                  gebietsleiter_id: user.id,
                  market_id: activeVisit.market.id,
                  fahrzeit_von: zeitData.fahrzeitVon,
                  fahrzeit_bis: zeitData.fahrzeitBis,
                  besuchszeit_von: zeitData.besuchszeitVon,
                  besuchszeit_bis: zeitData.besuchszeitBis,
                  kommentar: zeitData.kommentar,
                  food_prozent: zeitData.foodProzent
                });
                console.log('✅ Zeiterfassung saved successfully');
              } catch (error) {
                console.error('Error saving zeiterfassung:', error);
              }
            }
            
            // Record visit on completion (deduped by last_visit_date === today on backend)
            if (user?.id) {
              try {
                await marketService.recordVisit(activeVisit.market.id, user.id);
              } catch (visitError) {
                console.warn('Could not record market visit:', visitError);
              }
            }

            clearActiveVisit();
            setActiveVisit(null);
          }}
          onOpenVorbesteller={() => setIsVorbestellerOpen(true)}
          onOpenVorverkauf={() => setIsVorverkaufOpen(true)}
          onOpenProduktrechner={() => setIsActionSelectorOpen(true)}
        />
        
        {/* Modals need to be rendered alongside MarketVisitPage */}
        <ProductActionSelector
          isOpen={isActionSelectorOpen}
          onClose={() => setIsActionSelectorOpen(false)}
          onSelectProdukttausch={() => {
            setIsActionSelectorOpen(false);
            setIsCalculatorOpen(true);
          }}
          onSelectNaraIncentive={() => {
            setIsActionSelectorOpen(false);
            setIsNaraIncentiveOpen(true);
          }}
        />
        <ProductCalculator
          isOpen={isCalculatorOpen}
          onClose={() => setIsCalculatorOpen(false)}
        />
        <NaraIncentiveModal
          isOpen={isNaraIncentiveOpen}
          onClose={() => setIsNaraIncentiveOpen(false)}
        />
        <VorverkaufModal
          isOpen={isVorverkaufOpen}
          onClose={() => setIsVorverkaufOpen(false)}
        />
        <VorbestellerModal
          isOpen={isVorbestellerOpen}
          onClose={() => setIsVorbestellerOpen(false)}
        />
      </>
    );
  }

  // If there's an active tour, show the TourPage
  if (activeTour) {
    return <TourPage route={activeTour} user={data.user} onBack={() => setActiveTour(null)} />;
  }

  return (
    <div className={styles.dashboardWrapper}>
      {/* Aurora Background */}
      <div className={styles.auroraBackground}>
        <Aurora
          colorStops={["#60A5FA", "#3B82F6", "#1E40AF"]}
          blend={0.6}
          amplitude={0.8}
          speed={0.3}
        />
      </div>

      {/* Header */}
      <Header 
        firstName={user?.firstName || data.user.firstName} 
        avatar={glProfileData?.profile_picture_url || data.user.avatar}
        onLogout={handleLogout}
        onProfileClick={handleProfileClick}
        onLogoClick={() => setActiveTab('dashboard')}
        onBugReport={() => setIsBugReportOpen(true)}
      />

      {/* Main Content */}
      <main className={`${styles.main} ${isMobile ? styles.withBottomNav : ''}`}>
        <div className={styles.container}>
          {activeTab === 'dashboard' && (
            <>
              {dayTrackingStatus === 'active' && <div className={styles.vehicleStatus}>
                <span>Heute: {currentDayTracking?.vehicle_usage === 'without_car' ? 'Ohne Auto' : currentDayTracking?.vehicle_usage === 'with_car' ? 'Mit Auto' : 'Autonutzung noch offen'}</span>
                <button type="button" onClick={() => { setDayTrackingError(null); setDayTrackingModalMode('vehicle'); setIsDayTrackingModalOpen(true); }}>Ändern</button>
              </div>}
              {/* Bonus Hero Card */}
              <section className={styles.section}>
                <BonusHeroCard 
                  bonuses={realBonuses} 
                  isLoading={!realBonuses} 
                  onClick={handleBonusClick}
                  onMarketsClick={() => setIsMarketsVisitedOpen(true)}
                />
              </section>

              {/* Quick Actions */}
              <section className={styles.section}>
                <QuickActionsBar
                  openVisitsToday={data.quickActions.openVisitsToday}
                  pendingProdukttauschCount={pendingProdukttauschCount}
                  onStartVisit={handleStartVisit}
                  onVorverkauf={handleVorverkauf}
                  onVorbestellung={handleVorbestellung}
                  onCalculator={handleCalculator}
                  onPendingClick={() => setIsVorgemerktOpen(true)}
                  onZusatzZeiterfassung={() => setIsZusatzZeiterfassungOpen(true)}
                  onZeiterfassungVerlauf={() => setIsZeiterfassungVerlaufOpen(true)}
                />
              </section>

              {/* Market Frequency Alerts - Vorschläge für heute */}
              {(alertsLoading || alertsError || realAlerts.length > 0) && (
                <section className={styles.section}>
                  <MarketFrequencyAlerts
                    alerts={realAlerts}
                    isLoading={alertsLoading}
                    error={alertsError}
                    onRetry={() => setAlertsRetryCount(count => count + 1)}
                    onViewAll={handleViewAllFrequencies}
                    onMarketClick={handleMarketClick}
                  />
                </section>
              )}
            </>
          )}

          {activeTab === 'statistics' && (
            <StatisticsContent />
          )}

          {activeTab === 'fragebogen' && (
            <FragebogenAmpelPage glId={user?.id || ''} />
          )}

          {activeTab === 'vorbesteller' && (
            <VorbestellerHistoryPage onResumeQuestionnaire={setResumingQuestionnaire} />
          )}

          {activeTab === 'profile' && (
            <ProfilePage profile={profileData} />
          )}
        </div>
      </main>

      {/* Bottom Navigation - Always mounted, never remounts */}
      <BottomNav activeTab={activeTab} onTabChange={handleTabChange} />

      {/* Preorder Notification - Only on dashboard */}
      {activeTab === 'dashboard' && (
        <PreorderNotification 
          trigger={notificationTrigger} 
          onOpenVorbesteller={() => setIsVorbestellerOpen(true)}
        />
      )}

      {/* Market Selection Modal */}
      <MarketSelectionModal
        isOpen={isMarketModalOpen}
        onClose={() => setIsMarketModalOpen(false)}
        markets={realMarkets.length > 0 ? realMarkets : mockMarkets}
        onStartVisit={handleStartSingleVisit}
        onStartTour={handleStartTour}
        glHomeAddress={glProfileData ? `${glProfileData.address}, ${glProfileData.postal_code} ${glProfileData.city}` : ''}
      />

      {/* Market Detail Modal */}
      {selectedMarket && (
        <MarketDetailModal
          isOpen={true}
          onClose={() => setSelectedMarket(null)}
          onStartVisit={handleStartMarketVisit}
          market={selectedMarket}
        />
      )}

      {/* Product Action Selector */}
      <ProductActionSelector
        isOpen={isActionSelectorOpen}
        onClose={() => setIsActionSelectorOpen(false)}
        onSelectProdukttausch={() => {
          setIsActionSelectorOpen(false);
          setIsCalculatorOpen(true);
        }}
        onSelectNaraIncentive={() => {
          setIsActionSelectorOpen(false);
          setIsNaraIncentiveOpen(true);
        }}
      />

      {/* Product Calculator */}
      <ProductCalculator
        isOpen={isCalculatorOpen}
        onClose={() => setIsCalculatorOpen(false)}
      />

      {/* NARA-Incentive Modal */}
      <NaraIncentiveModal
        isOpen={isNaraIncentiveOpen}
        onClose={() => setIsNaraIncentiveOpen(false)}
      />

      {/* Vorverkauf Modal */}
      <VorverkaufModal
        isOpen={isVorverkaufOpen}
        onClose={() => setIsVorverkaufOpen(false)}
      />

      {/* Vorbesteller Modal */}
      <VorbestellerModal
        isOpen={isVorbestellerOpen}
        onClose={() => setIsVorbestellerOpen(false)}
      />

      <ZusatzZeiterfassungModal
        isOpen={isZusatzZeiterfassungOpen}
        onClose={() => setIsZusatzZeiterfassungOpen(false)}
        onSubmit={async (entries) => {
          if (!user?.id) return;
          try {
            const response = await fetch(`${API_BASE_URL}/fragebogen/zusatz-zeiterfassung`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                gebietsleiter_id: user.id,
                entries: entries
              })
            });
            if (!response.ok) {
              const error = await response.json();
              throw new Error(error.error || 'Failed to save');
            }
            console.log('✅ Zusatz Zeiterfassung entries saved');
          } catch (error) {
            console.error('Error saving zusatz zeiterfassung:', error);
            alert('Fehler beim Speichern der Zeiteinträge');
          }
          setIsZusatzZeiterfassungOpen(false);
        }}
      />

      <ZeiterfassungVerlaufModal
        isOpen={isZeiterfassungVerlaufOpen}
        onClose={() => setIsZeiterfassungVerlaufOpen(false)}
      />

      {/* Bug Report Modal */}
      <BugReportModal
        isOpen={isBugReportOpen}
        onClose={() => setIsBugReportOpen(false)}
      />

      {/* Vorgemerkte Produkttausch Modal */}
      <VorgemerktModal
        isOpen={isVorgemerktOpen}
        glId={user?.id || ''}
        onClose={() => setIsVorgemerktOpen(false)}
        onFulfill={() => {
          fetchPendingCount();
        }}
      />

      {/* Chat Bubble */}
      <ChatBubble />

      <DayTrackingButton
        isActive={dayTrackingStatus === 'active'}
        onClick={handleDayTrackingClick}
      />

      {/* Day Tracking Modal */}
      <DayTrackingModal
        isOpen={isDayTrackingModalOpen}
        onClose={() => {
          // Only allow closing if not force close mode
          if (dayTrackingModalMode !== 'force_close' && dayTrackingModalMode !== 'close_previous') {
            setIsDayTrackingModalOpen(false);
          }
        }}
        mode={dayTrackingModalMode}
        onStartDay={handleStartDay}
        vehicleUsage={(dayTrackingModalMode === 'close_previous' ? pendingClosureDay : currentDayTracking)?.vehicle_usage || 'undecided'}
        onVehicleUsage={handleVehicleUsage}
        onEndDay={handleEndDay}
        checkKmRequired={async () => {
          if (!user?.id) return true;
          const date = dayTrackingModalMode === 'close_previous' ? pendingClosureDay?.tracking_date : undefined;
          const summary = await dayTrackingService.getDaySummary(user.id, date);
          return summary.kmRequired !== false;
        }}
        onSubmitKmStand={handleSubmitPendingKm}
        requiresStartKmBeforeEnd={
          dayTrackingModalMode === 'close_previous'
            ? pendingClosureDay?.km_stand_start == null
            : currentDayTracking?.km_stand_start == null
        }
        blockingDate={pendingClosureDay?.tracking_date}
        summary={daySummary}
        dayContext={dayTrackingModalContext}
        errorMessage={dayTrackingError}
      />

      {/* Admin Panel */}
      <AdminPanel
        isOpen={isAdminPanelOpen}
        onClose={() => setIsAdminPanelOpen(false)}
      />

      {/* Onboarding Modal */}
      <OnboardingModal
        isOpen={isOnboardingOpen}
        onComplete={handleOnboardingComplete}
      />

      {/* Markets Visited Modal */}
      <MarketsVisitedModal
        isOpen={isMarketsVisitedOpen}
        markets={realMarkets}
        userId={user?.id || ''}
        onClose={() => setIsMarketsVisitedOpen(false)}
      />

      {/* Wochen-Check Modal */}
      <WochenCheckModal
        isOpen={isWochenCheckOpen}
        onClose={() => setIsWochenCheckOpen(false)}
      />

      {/* Dev Panel */}
      <DevPanel onCompleteNextMarket={() => {}} />
    </div>
  );
};
