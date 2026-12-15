import React from 'react';
import piIconUrl from '../../assets/pi-icon.svg';

interface PiLogoProps {
  className?: string;
  alt?: string;
}

export const PiLogo: React.FC<PiLogoProps> = ({ className = 'w-6 h-6', alt = 'Pi' }) => {
  return (
    <img
      src={piIconUrl}
      alt={alt}
      draggable={false}
      className={`select-none shrink-0 ${className}`}
    />
  );
};
