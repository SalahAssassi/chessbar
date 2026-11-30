/** Remonté à chaque changement de rubrique : la nouvelle page apparaît en fondu. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="animate-page-in">{children}</div>;
}
