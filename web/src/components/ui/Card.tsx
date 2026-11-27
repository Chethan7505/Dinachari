import type { HTMLAttributes, ReactNode } from "react";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  padding?: "sm" | "md" | "lg";
}

const PAD_CLASSES = {
  sm: "p-3.5",
  md: "p-5",
  lg: "p-6",
};

export function Card({ children, padding = "md", className = "", ...rest }: CardProps) {
  return (
    <div
      className={`rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)] ${PAD_CLASSES[padding]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}
