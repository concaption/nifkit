// Re-mounts on every navigation (unlike layout), so each page gently rises in.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="animate-rise">{children}</div>;
}
