// Adapted from shadcn/ui new-york-v4 Button (MIT), using WingOS CSS variants.
export function Button({
  className = "",
  variant = "default",
  size = "default",
  ...props
}) {
  return (
    <button
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={"wingButton " + className}
      {...props}
    />
  );
}
