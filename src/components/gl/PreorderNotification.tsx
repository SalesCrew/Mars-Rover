import React, { useState, useEffect } from 'react';
import { ShoppingCart, Bell } from '@phosphor-icons/react';
import { API_BASE_URL } from '../../config/database';
import styles from './PreorderNotification.module.css';
import { isKwSellDay } from '../../utils/waveKwSchedule';

interface Welle {
  id: string;
  name: string;
  image: string | null;
  startDate: string;
  endDate: string;
  kwDays?: Array<{ kw: string; days: string[] }>;
}

interface PreorderNotificationProps {
  trigger?: number;
  onOpenVorbesteller?: () => void;
}

// Selling day today: KW + day in the wave's own year (KW days carry no year).
const isWaveSellableToday = (welle: Welle): boolean =>
  isKwSellDay(welle.kwDays, welle.startDate, welle.endDate);

export const PreorderNotification: React.FC<PreorderNotificationProps> = ({
  trigger = 0,
  onOpenVorbesteller,
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const [activeWaves, setActiveWaves] = useState<Welle[]>([]);

  useEffect(() => {
    const fetchActiveWaves = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/wellen`);
        if (response.ok) {
          const wellen = await response.json();
          const sellableToday = wellen.filter((w: Welle) =>
            w.startDate && w.endDate && isWaveSellableToday(w)
          );
          setActiveWaves(sellableToday);
        }
      } catch (error) {
        console.error('Error fetching waves:', error);
      }
    };
    fetchActiveWaves();
  }, []);

  useEffect(() => {
    if (activeWaves.length === 0) return;

    if (trigger === 0) {
      const slideInTimer = setTimeout(() => setIsVisible(true), 500);
      const slideOutTimer = setTimeout(() => setIsVisible(false), 6000);
      return () => { clearTimeout(slideInTimer); clearTimeout(slideOutTimer); };
    } else {
      setIsVisible(true);
      const slideOutTimer = setTimeout(() => setIsVisible(false), 5000);
      return () => clearTimeout(slideOutTimer);
    }
  }, [trigger, activeWaves.length]);

  const handleClick = () => {
    onOpenVorbesteller?.();
    setIsVisible(false);
  };

  if (activeWaves.length === 0) return null;

  const count = activeWaves.length;

  return (
    <div
      className={`${styles.notificationCard} ${isVisible ? styles.visible : ''}`}
      onClick={handleClick}
    >
      <div className={styles.topRow}>
        <div className={styles.iconSection}>
          <Bell size={22} weight="fill" />
        </div>

        <div className={styles.contentSection}>
          <p className={styles.label}>Heute gibt es Vorbestellungen</p>
          <p className={styles.count}>{count} {count === 1 ? 'Welle' : 'Wellen'}</p>
        </div>
      </div>

      <button className={styles.orderButton} onClick={handleClick}>
        <ShoppingCart size={15} weight="bold" />
        <span>Jetzt vorbestellen</span>
      </button>
    </div>
  );
};
