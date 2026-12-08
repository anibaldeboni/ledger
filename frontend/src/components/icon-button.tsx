import type { ComponentProps } from "react"
import { Button } from "./ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip"

type IconButtonProps = ComponentProps<typeof Button> & {
  /** Accessible name of the button; also the tooltip copy by default. */
  label: string
  /** Tooltip copy when it must differ from the accessible name. */
  tooltip?: string
}

function IconButton({ label, tooltip, disabled, children, ...props }: IconButtonProps) {
  const button = (
    <Button aria-label={label} disabled={disabled} {...props}>
      {children}
    </Button>
  )

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {disabled ? (
          // Disabled buttons ignore pointer events, so the trigger sits on a focusable wrapper.
          <span className="inline-flex" tabIndex={0} aria-label={label}>
            {button}
          </span>
        ) : (
          button
        )}
      </TooltipTrigger>
      <TooltipContent>{tooltip ?? label}</TooltipContent>
    </Tooltip>
  )
}

export { IconButton }
