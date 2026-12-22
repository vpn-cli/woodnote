// The affectUI components used on the woodnote demo, ported to plain HTML. Licence: ./LICENSE.
// initAffect(root, play) binds every component inside root; play(name, options) plays what no press makes.
import { initButton } from "./parts/button.js";
import { initIconButton } from "./parts/icon-button.js";
import { initSwitch } from "./parts/switch.js";
import { initSegmentedControl } from "./parts/segmented-control.js";
import { initToggleGroup } from "./parts/toggle-group.js";
import { initSelect } from "./parts/select.js";
import { initDropdownMenu } from "./parts/dropdown-menu.js";
import { initDialog } from "./parts/dialog.js";
import { initPopover } from "./parts/popover.js";
import { initTooltip } from "./parts/tooltip.js";
import { initRating } from "./parts/rating.js";
import { initNumberInput } from "./parts/number-input.js";
import { initOtpInput } from "./parts/otp-input.js";
import { initTagInput } from "./parts/tag-input.js";
import { initReactionBar } from "./parts/reaction-bar.js";
export { updateButton } from "./parts/button.js";

const INITS = [
  initButton,
  initIconButton,
  initSwitch,
  initSegmentedControl,
  initToggleGroup,
  initSelect,
  initDropdownMenu,
  initDialog,
  initPopover,
  initTooltip,
  initRating,
  initNumberInput,
  initOtpInput,
  initTagInput,
  initReactionBar,
];

export function initAffect(root = document, play = () => {}) {
  for (const init of INITS) init(root, play);
}
