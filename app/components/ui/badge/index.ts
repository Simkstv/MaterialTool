import type { VariantProps } from "class-variance-authority"
import { cva } from "class-variance-authority"

export { default as Badge } from "./Badge.vue"

export const badgeVariants = cva(
  "inline-flex items-center justify-center border font-medium w-fit whitespace-nowrap shrink-0 [&>svg]:pointer-events-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive transition-[color,box-shadow] overflow-hidden",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground [a&]:hover:bg-primary/90",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/90",
        destructive:
         "border-transparent bg-destructive text-white [a&]:hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60",
        outline:
          "text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
        success:
          "border-transparent bg-brand-mint text-brand-mint-foreground [a&]:hover:bg-brand-mint-hover",
      },
      size: {
        default:
          "h-8 gap-1.5 rounded-full px-3 text-sm leading-5 has-[>svg]:px-2.5 [&>svg]:size-4 md:h-5.5 md:gap-1 md:px-2 md:py-0.5 md:text-xs md:leading-4 md:has-[>svg]:px-2 md:[&>svg]:size-3",
        sm:
          "h-5 gap-1 rounded-full px-1.5 py-0 text-xs leading-4 [&>svg]:size-3",
        chip:
          "h-8 gap-2 rounded-full px-4 text-sm leading-5 has-[>svg]:pl-2 has-[>svg]:pr-3 [&>svg]:size-[18px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
)
export type BadgeVariants = VariantProps<typeof badgeVariants>
