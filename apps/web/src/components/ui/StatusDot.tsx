import React from 'react';

interface StatusDotProps {
  status: 'active' | 'offline';
}

export const StatusDot: React.FC<StatusDotProps> = ({ status }) => {
  return (
    <div className={status === 'active'
      ? 'w-1.5 h-1.5 rounded-full bg-aperture-green shadow-[0_0_8px_var(--aperture-green)]'
      : 'w-1.5 h-1.5 rounded-full bg-text opacity-40'
    } />
  );
};
