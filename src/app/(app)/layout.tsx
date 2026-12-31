import Nav from "@/components/Nav";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <Nav />
      <main className="w-full px-3 sm:px-4 py-6">{children}</main>
    </div>
  );
}
