/**
 * Day Tracking Service
 * Handles all API calls for the day time tracking system
 */

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';
const DAY_TRACKING_API = `${API_BASE_URL}/fragebogen/day-tracking`;

// ============================================================================
// TYPES
// ============================================================================

export type VehicleUsage = 'undecided' | 'with_car' | 'without_car';

export type DayTrackingStatus = 'active' | 'completed' | 'force_closed' | 'not_started';

export interface DayTracking {
  id: string;
  gebietsleiter_id: string;
  tracking_date: string;
  day_start_time: string | null;
  day_end_time: string | null;
  skipped_first_fahrzeit: boolean;
  vehicle_usage: VehicleUsage;
  vehicle_usage_version: number;
  vehicle_start_time?: string | null;
  total_fahrzeit: string | null;
  total_besuchszeit: string | null;
  total_unterbrechung: string | null;
  total_arbeitszeit: string | null;
  markets_visited: number;
  km_stand_start: number | null;
  km_stand_start_deferred?: boolean;
  km_stand_end: number | null;
  status: DayTrackingStatus;
  created_at: string;
  updated_at: string;
}

export interface MarketVisitForDay {
  id: string;
  market_id: string;
  market_name: string;
  market_start_time: string | null;
  market_end_time: string | null;
  besuchszeit_von: string | null;
  besuchszeit_bis: string | null;
  besuchszeit_diff: string | null;
  calculated_fahrzeit: string | null;
  visit_order: number;
  created_at: string;
}

export interface DayLastEntry {
  source: 'day_start' | 'market' | 'zusatz' | string;
  label: string;
  time: string | null;
  date: string;
}

export interface DaySummary {
  kmRequired?: boolean;
  dayTracking: DayTracking | null;
  marketVisits: MarketVisitForDay[];
  lastEntry?: DayLastEntry | null;
  totalFahrzeit: string;
  totalBesuchszeit: string;
  totalUnterbrechung: string;
  totalArbeitszeit: string;
  marketsVisited: number;
}

export interface StartDayRequest {
  vehicleUsage?: VehicleUsage;
  skipFahrzeit: boolean;
  startTime?: string;
  kmStandStart?: string;
}

export interface EndDayRequest {
  endTime: string;
  forceClose?: boolean;
  date?: string;
  kmStandStart?: string;
  kmStandEnd?: string;
}

// ============================================================================
// SERVICE
// ============================================================================

class DayTrackingService {
  async setVehicleUsage(glId: string, day: DayTracking, usage: VehicleUsage): Promise<DayTracking> {
    const response = await fetch(`${DAY_TRACKING_API}/vehicle-use`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gebietsleiter_id: glId, date: day.tracking_date, updated_at: day.updated_at, vehicle_usage_version: day.vehicle_usage_version, vehicle_usage: usage }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Autonutzung konnte nicht gespeichert werden.');
    return data;
  }

  async repairDay(glId: string, options: { date: string; day_start_time: string; day_end_time: string; vehicle_usage: VehicleUsage; km_stand_start?: string; km_stand_end?: string }): Promise<DayTracking> {
    const response = await fetch(`${DAY_TRACKING_API}/repair`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gebietsleiter_id: glId, ...options }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Tagesdaten konnten nicht ergänzt werden.');
    return data;
  }

  /**
   * Start a new day tracking session
   */
  async startDay(glId: string, options: StartDayRequest): Promise<DayTracking> {
    const url = `${DAY_TRACKING_API}/start`;
    console.log('🟡 dayTrackingService.startDay:', { url, glId, options });
    
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          gebietsleiter_id: glId,
          skip_fahrzeit: options.skipFahrzeit,
          vehicle_usage: options.vehicleUsage,
          start_time: options.startTime,
          km_stand_start: options.kmStandStart,
        }),
      });

      console.log('🟡 startDay response status:', response.status);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ startDay error response:', errorText);
        let errorData;
        try { errorData = JSON.parse(errorText); } catch { errorData = { error: errorText }; }
        throw new Error(errorData.error || `Failed to start day (HTTP ${response.status})`);
      }

      const data = await response.json();
      console.log('✅ startDay success:', data);
      return data;
    } catch (error) {
      console.error('❌ Error in startDay:', error);
      throw error;
    }
  }

  /**
   * End the current day tracking session
   */
  async endDay(glId: string, options: EndDayRequest): Promise<DayTracking> {
    try {
      const response = await fetch(`${DAY_TRACKING_API}/end`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          gebietsleiter_id: glId,
          end_time: options.endTime,
          force_close: options.forceClose || false,
          tracking_date: options.date,
          km_stand_start: options.kmStandStart,
          km_stand_end: options.kmStandEnd,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        let errorData: any = {};
        try {
          errorData = JSON.parse(errorText);
        } catch {
          errorData = { error: errorText };
        }
        const error = new Error(errorData.error || 'Failed to end day') as Error & { code?: string; status?: number };
        error.code = errorData.code;
        error.status = response.status;
        throw error;
      }

      return response.json();
    } catch (error) {
      console.error('Error ending day:', error);
      throw error;
    }
  }

  /**
   * Get the current day tracking status for a GL
   */
  async getStatus(glId: string, date?: string): Promise<DayTracking | null> {
    try {
      const dateParam = date || new Date().toISOString().split('T')[0];
      const response = await fetch(`${DAY_TRACKING_API}/status/${glId}?date=${dateParam}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        if (response.status === 404) {
          return null; // No day tracking record exists
        }
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to get day status');
      }

      return response.json();
    } catch (error) {
      console.error('Error getting day status:', error);
      throw error;
    }
  }

  /**
   * Get the oldest still-active day before today. Starting a newer day must wait
   * until this record is closed with both KM stands.
   */
  async getPendingClosure(glId: string): Promise<DayTracking | null> {
    try {
      const response = await fetch(`${DAY_TRACKING_API}/pending-closure/${glId}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        if (response.status === 404) {
          return null;
        }
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to get pending day closure');
      }

      return response.json();
    } catch (error) {
      console.error('Error getting pending day closure:', error);
      throw error;
    }
  }

  /**
   * Get all market visits for a GL on a specific date
   */
  async getMarketVisitsForDay(glId: string, date?: string): Promise<MarketVisitForDay[]> {
    try {
      const dateParam = date || new Date().toISOString().split('T')[0];
      const response = await fetch(`${DAY_TRACKING_API}/${glId}/${dateParam}/visits`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to get market visits');
      }

      return response.json();
    } catch (error) {
      console.error('Error getting market visits:', error);
      throw error;
    }
  }

  /**
   * Get the full day summary including all visits and calculated totals
   */
  async getDaySummary(glId: string, date?: string): Promise<DaySummary> {
    try {
      const dateParam = date || new Date().toISOString().split('T')[0];
      const response = await fetch(`${DAY_TRACKING_API}/${glId}/${dateParam}/summary`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to get day summary');
      }

      return response.json();
    } catch (error) {
      console.error('Error getting day summary:', error);
      throw error;
    }
  }

  /**
   * Record market visit start time
   */
  async recordMarketStart(glId: string, marketId: string): Promise<{ visit_order: number; calculated_fahrzeit: string | null }> {
    try {
      const now = new Date();
      const startTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
      const response = await fetch(`${DAY_TRACKING_API}/market-start`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          gebietsleiter_id: glId,
          market_id: marketId,
          start_time: startTime,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to record market start');
      }

      return response.json();
    } catch (error) {
      console.error('Error recording market start:', error);
      throw error;
    }
  }

  /**
   * Update day tracking times (day_start_time or day_end_time)
   */
  async updateDayTimes(glId: string, date: string, times: { day_start_time?: string; day_end_time?: string; km_stand_start?: number; km_stand_end?: number }): Promise<DayTracking> {
    try {
      const response = await fetch(`${DAY_TRACKING_API}/update-times`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          gebietsleiter_id: glId,
          date,
          ...times,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to update day times');
      }

      return response.json();
    } catch (error) {
      console.error('Error updating day times:', error);
      throw error;
    }
  }

  /**
   * Update km_stand_start or km_stand_end for a specific date
   */
  async updateDayKm(glId: string, date: string, data: { km_stand_start?: number; km_stand_end?: number }): Promise<DayTracking> {
    try {
      const response = await fetch(`${DAY_TRACKING_API}/update-km`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gebietsleiter_id: glId, date, ...data }),
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to update KM Stand');
      }
      return response.json();
    } catch (error) {
      console.error('Error updating KM Stand:', error);
      throw error;
    }
  }

  /**
   * Update km_stand_start on today's active day tracking record
   */
  async updateKmStandStart(glId: string, kmStandStart: string): Promise<DayTracking> {
    try {
      const response = await fetch(`${DAY_TRACKING_API}/update-km-start`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          gebietsleiter_id: glId,
          km_stand_start: kmStandStart,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to update km_stand_start');
      }
      return response.json();
    } catch (error) {
      console.error('Error updating km_stand_start:', error);
      throw error;
    }
  }

  /**
   * Helper: Format interval string (HH:MM:SS) to readable format (Xh Ym)
   */
  formatInterval(interval: string | null): string {
    if (!interval) return '0:00';
    
    // Handle HH:MM:SS format
    const parts = interval.split(':');
    if (parts.length >= 2) {
      const hours = parseInt(parts[0], 10);
      const minutes = parseInt(parts[1], 10);
      if (hours > 0) {
        return `${hours}:${minutes.toString().padStart(2, '0')}`;
      }
      return `0:${minutes.toString().padStart(2, '0')}`;
    }
    
    return interval;
  }

  /**
   * Helper: Get current time as HH:MM string
   */
  getCurrentTime(): string {
    const now = new Date();
    return `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
  }

  /**
   * Helper: Check if it's past 9 PM (21:00)
   */
  isPast9PM(): boolean {
    return new Date().getHours() >= 21;
  }
}

export const dayTrackingService = new DayTrackingService();
