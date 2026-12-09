export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="rounded-lg bg-danger-bg px-3.5 py-2.5 text-sm font-medium text-danger"
    >
      {message}
    </p>
  );
}
