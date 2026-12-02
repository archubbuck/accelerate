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

export type DataTableProps = {
  caption: string;
  hideCaption?: boolean;
  className?: string;
} & (
  | { children: ReactNode; state?: never }
  | {
      children?: never;
      state: { kind: "loading" | "empty" | "error"; message: ReactNode };
    }
);

export function DataTable({ caption, hideCaption = false, children, className, state }: DataTableProps) {
  const containerClass = ["acc-table-container", className].filter(Boolean).join(" ");

  if (state) {
    return (
      <div className={containerClass} role="group" aria-label={caption}>
        <InlineNotice tone={state.kind === "error" ? "error" : "info"}>
          {state.message}
        </InlineNotice>
      </div>
    );
  }

  return (
    <div className={containerClass} role="region" aria-label={caption} tabIndex={0}>
      <table className="acc-table">
        <caption className={hideCaption ? "acc-table-caption-hidden" : undefined}>{caption}</caption>
        {children}
      </table>
    </div>
  );
}

export type MetricCardProps = Omit<ComponentPropsWithoutRef<"dl">, "children"> & {
  label: ReactNode;
  value: ReactNode;
  description?: ReactNode;
};

export function MetricCard({ label, value, description, className, ...props }: MetricCardProps) {
  return (
    <dl {...props} className={["acc-card", "acc-metric", className].filter(Boolean).join(" ")}>
      <dt>{label}</dt>
      <dd>
        <div className="acc-metric-value">{value}</div>
        {description != null && <div className="acc-description">{description}</div>}
      </dd>
    </dl>
  );
}

export type DetailListItem = {
  id: string;
  label: ReactNode;
  value: ReactNode;
};

export type DetailListProps = Omit<ComponentPropsWithoutRef<"dl">, "children"> & {
  items: readonly DetailListItem[];
};

export function DetailList({ items, className, ...props }: DetailListProps) {
  return (
    <dl {...props} className={["acc-detail-list", className].filter(Boolean).join(" ")}>
      {items.map(({ id, label, value }) => (
        <div key={id}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
