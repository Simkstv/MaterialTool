import type { VariantProps } from "class-variance-authority"
import { cva } from "class-variance-authority"

export { default as Button } from "./Button.vue"

export const buttonVariants = cva(
  "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-all active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary/80",
        destructive:
          "bg-destructive text-white hover:bg-destructive/90 active:bg-destructive/80 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60 dark:active:bg-destructive/75",
        outline:
          "border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground active:bg-accent active:text-accent-foreground dark:bg-input/30 dark:border-input dark:hover:bg-input/50 dark:active:bg-input/60",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80 active:bg-secondary/70",
        ghost:
          "hover:bg-accent hover:text-accent-foreground active:bg-accent active:text-accent-foreground dark:hover:bg-accent/50 dark:active:bg-accent/60",
        "ghost-destructive":
          "text-destructive hover:bg-destructive/10 hover:text-destructive active:bg-destructive/15 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:hover:bg-destructive/20 dark:active:bg-destructive/25",
        link: "text-primary underline-offset-4 hover:underline active:opacity-70",
      },
      size: {
        "default": "h-11 px-4 py-2 has-[>svg]:px-3 md:h-9",
        "xs": "relative h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-[''] md:h-6 md:before:hidden [&_svg:not([class*='size-'])]:size-3",
        "sm": "h-11 gap-1.5 px-3 has-[>svg]:px-2.5 md:h-8",
        "lg": "h-11 px-6 has-[>svg]:px-4 md:h-10",
        "icon": "size-11 md:size-9",
        "icon-xs": "relative size-6 rounded-md before:absolute before:-inset-2.5 before:content-[''] md:before:hidden [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-11 md:size-8",
        "icon-lg": "size-11 md:size-10",
      },
      roundness: {
        default: "rounded-xl md:rounded-md",
        rounded: "rounded-full",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
      roundness: "default",
    },
  },
)
export type ButtonVariants = VariantProps<typeof buttonVariants>
