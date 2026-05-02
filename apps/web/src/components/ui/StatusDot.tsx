import React from 'react';
import styles from './StatusDot.module.css';

interface StatusDotProps {
  status: 'active' | 'offline';
}

export const StatusDot: React.FC<StatusDotProps> = ({ status }) => {
  return (
    <div className={`${styles.statusDot} ${styles[status]}`} />
  );
};
