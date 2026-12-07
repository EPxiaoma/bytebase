import type { ButtonProps } from "@/components/ui/button";
import type { ControlSize } from "@/components/ui/styles.stylex";

type AgentHelpButtonProps = Omit<
  ButtonProps,
  "variant" | "size" | "children"
> & {
  children: string;
  size?: ControlSize;
  iconOnly?: boolean;
};

// AI / Agent features are completely disabled in the internal edition.
export function AgentHelpButton(_props: AgentHelpButtonProps) {
  return null;
}
