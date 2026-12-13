import React from "react";

interface EmailButtonProps {
  href: string;
  children: React.ReactNode;
}

export function EmailButton({ href, children }: EmailButtonProps) {
  return (
    <a
      href={href}
      style={{
        backgroundColor: "#000000",
        color: "#ffffff",
        border: "1px solid #000000",
        borderRadius: "4px",
        fontSize: "16px",
        fontWeight: "500",
        padding: "12px 24px",
        textDecoration: "none",
        display: "inline-block",
        textAlign: "center" as const,
        minWidth: "120px",
        boxSizing: "border-box" as const,
        float: "left" as const,
        clear: "both" as const,
      }}
    >
      {children}
    </a>
  );
}
