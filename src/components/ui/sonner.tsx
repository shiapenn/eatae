import { Toaster as Sonner, toast } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="system"
      className="toaster group !z-toast"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg group-[.toaster]:rounded-lg group-[.toaster]:p-4 group-[.toaster]:text-sm group-[.toaster]:leading-relaxed motion-reduce:transition-none",
          description: "group-[.toast]:text-foreground group-[.toast]:leading-relaxed",
          success: "group-[.toaster]:bg-success-subtle group-[.toaster]:border-success/30",
          warning: "group-[.toaster]:bg-warning-subtle/40 group-[.toaster]:border-warning/40",
          error: "group-[.toaster]:bg-destructive/5 group-[.toaster]:border-destructive/30",
          info: "group-[.toaster]:bg-muted/40 group-[.toaster]:border-border",
          actionButton: "group-[.toast]:bg-hero group-[.toast]:text-hero-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster, toast };
