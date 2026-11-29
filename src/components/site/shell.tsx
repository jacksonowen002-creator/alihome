import { Footer } from "@/components/site/footer";
import { Header } from "@/components/site/header";

export function Shell({
  children,
  variant = "customer",
  footer = false,
}: {
  children: React.ReactNode;
  variant?: "customer" | "provider" | "marketing";
  footer?: boolean;
}) {
  return (
    <div className="min-h-screen bg-sand">
      <Header variant={variant} />
      <main>{children}</main>
      {footer ? <Footer /> : null}
    </div>
  );
}
