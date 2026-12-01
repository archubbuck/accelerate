import type { ComponentPropsWithoutRef, ReactNode } from "react";

export { AppShell, type AppShellLink, type AppShellLinkProps, type AppShellProps } from "./app-shell.js";

export type PageHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
};

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <header className="acc-page-header">
      <div>
        <h1>{title}</h1>
        {description != null && <div className="acc-description">{description}</div>}
      </div>
      {actions != null && <div className="acc-actions">{actions}</div>}
    </header>
  );
}

export type SectionCardProps = ComponentPropsWithoutRef<"section">;

export function SectionCard({ className, ...props }: SectionCardProps) {
  return <section {...props} className={["acc-card", className].filter(Boolean).join(" ")} />;
}

export type ButtonProps = ComponentPropsWithoutRef<"button"> & {
  variant?: "primary" | "secondary";
};

export function Button({ type = "button", variant = "primary", className, ...props }: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      data-variant={variant}
      className={["acc-button", className].filter(Boolean).join(" ")}
    />
  );
}

export type FormFieldProps = Omit<ComponentPropsWithoutRef<"input">, "id" | "children"> & {
  id: string;
  label: ReactNode;
  description?: ReactNode;
  error?: string;
};

export function FormField({ id, label, description, error, className, ...props }: FormFieldProps) {
  const descriptionId = description != null ? id + "-description" : undefined;
  const errorId = error ? id + "-error" : undefined;
  const describedBy = [props["aria-describedby"], descriptionId, errorId].filter(Boolean).join(" ");
  return (
    <div className="acc-field">
      <label htmlFor={id}>{label}</label>
      {descriptionId && <div className="acc-description" id={descriptionId}>{description}</div>}
      <input
        {...props}
        id={id}
        aria-describedby={describedBy || undefined}
        aria-invalid={error ? true : props["aria-invalid"]}
        className={["acc-field-input", className].filter(Boolean).join(" ")}
      />
      {errorId && <div className="acc-field-error" id={errorId}>{error}</div>}
    </div>
  );
}

export type InlineNoticeProps = ComponentPropsWithoutRef<"div"> & {
  tone?: "info" | "success" | "warning" | "error";
};

export function InlineNotice({ tone = "info", role, className, ...props }: InlineNoticeProps) {
  return (
    <div
      {...props}
      role={role ?? (tone === "error" ? "alert" : "status")}
      data-tone={tone}
      className={["acc-notice", className].filter(Boolean).join(" ")}
    />
  );
}
