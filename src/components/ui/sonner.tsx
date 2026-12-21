import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      toastOptions={{
        classNames: {
          toast: "gl-toast",
          actionButton: "gl-toast-action",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
