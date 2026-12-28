"use client";
import { useState, type ReactNode, type FormEvent } from "react";
import { useRouter } from "next/navigation";
export default function ActionForm({
  endpoint,
  children,
  label,
  method = "POST",
  confirm,
  inline = false,
}: {
  endpoint: string;
  children?: ReactNode;
  label: string;
  method?: string;
  confirm?: string;
  inline?: boolean;
}) {
  const [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const router = useRouter();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirm && !window.confirm(confirm)) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Please try again.");
      if (data.redirect) {
        router.push(data.redirect);
        router.refresh();
      } else {
        setMessage(data.message ?? "Saved.");
        if (data.refresh) router.refresh();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <form onSubmit={submit} className={inline ? "inline-form" : undefined}>
      {children}
      <button
        type="submit"
        disabled={pending}
        className={inline ? "text-button" : undefined}
      >
        {pending ? "Please wait…" : label}
      </button>
      {error && (
        <p role="alert" className="form-message">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="form-message">
          {message}
        </p>
      )}
    </form>
  );
}
