import type { HTMLAttributes } from 'react';

type SurfaceProps = HTMLAttributes<HTMLDivElement>;

export function Card({ className = '', ...props }: SurfaceProps) {
  return <section className={`ui-card ${className}`.trim()} {...props} />;
}

export function CardHeader({ className = '', ...props }: SurfaceProps) {
  return <header className={`ui-card-header ${className}`.trim()} {...props} />;
}

export function CardTitle({ className = '', ...props }: SurfaceProps) {
  return <h2 className={`ui-card-title ${className}`.trim()} {...props} />;
}

export function CardDescription({ className = '', ...props }: SurfaceProps) {
  return <p className={`ui-card-description ${className}`.trim()} {...props} />;
}

export function CardContent({ className = '', ...props }: SurfaceProps) {
  return <div className={`ui-card-content ${className}`.trim()} {...props} />;
}
