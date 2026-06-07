import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'outline' | 'ghost' | 'danger';
  recording?: boolean;
  iconOnly?: boolean;
}

const VARIANT_CLASSES: Record<string, string> = {
  primary: 'bg-accent-brand text-white hover:opacity-90 hover:-translate-y-px',
  outline: 'bg-transparent border border-border text-text hover:border-accent hover:text-accent',
  ghost: 'bg-transparent text-text border-none hover:bg-bg-inset hover:text-text-h',
  danger: 'bg-aperture-rust text-white',
};

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  recording,
  className = '',
  ...props
}) => {
  const buttonClasses = [
    'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-sm font-mono text-sm font-semibold uppercase tracking-wider cursor-pointer transition-all duration-200 border border-transparent disabled:opacity-50 disabled:cursor-not-allowed',
    VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary,
    recording ? 'bg-accent-secondary text-white animate-pulse' : '',
    className,
  ].filter(Boolean).join(' ');

  return (
    <button className={buttonClasses} {...props}>
      {children}
    </button>
  );
};
