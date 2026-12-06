import { Directive, DestroyRef, ElementRef, afterNextRender, inject, output } from "@angular/core";
import { attachComponentBehavior, componentParts, type ComponentBehavior, type ComponentValueEvent } from "@acceleratorsdk/ui/components";

function connectBehavior(behavior: ComponentBehavior) {
  const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const destroy = inject(DestroyRef);
  afterNextRender(() => { destroy.onDestroy(attachComponentBehavior(behavior, element)); });
}

@Directive({ selector: "div[accAccordion]", standalone: true, host: { "[class]": "componentClass" } })
export class AccAccordion {
  protected readonly componentClass = componentParts.Accordion.className;
  constructor() { connectBehavior("accordion"); }
}

@Directive({ selector: "div[accAlert]", standalone: true, host: { "[class]": "componentClass", "role": "status" } })
export class AccAlert {
  protected readonly componentClass = componentParts.Alert.className;
}

@Directive({ selector: "dialog[accAlertDialog]", standalone: true, host: { "[class]": "componentClass", "role": "alertdialog" } })
export class AccAlertDialog {
  protected readonly componentClass = componentParts.AlertDialog.className;
  constructor() { connectBehavior("dialog"); }
}

@Directive({ selector: "div[accAspectRatio]", standalone: true, host: { "[class]": "componentClass" } })
export class AccAspectRatio {
  protected readonly componentClass = componentParts.AspectRatio.className;
}

@Directive({ selector: "article[accAttachment]", standalone: true, host: { "[class]": "componentClass" } })
export class AccAttachment {
  protected readonly componentClass = componentParts.Attachment.className;
}

@Directive({ selector: "span[accAvatar]", standalone: true, host: { "[class]": "componentClass" } })
export class AccAvatar {
  protected readonly componentClass = componentParts.Avatar.className;
  constructor() { connectBehavior("avatar"); }
}

@Directive({ selector: "span[accBadge]", standalone: true, host: { "[class]": "componentClass" } })
export class AccBadge {
  protected readonly componentClass = componentParts.Badge.className;
}

@Directive({ selector: "nav[accBreadcrumb]", standalone: true, host: { "[class]": "componentClass" } })
export class AccBreadcrumb {
  protected readonly componentClass = componentParts.Breadcrumb.className;
}

@Directive({ selector: "div[accBubble]", standalone: true, host: { "[class]": "componentClass" } })
export class AccBubble {
  protected readonly componentClass = componentParts.Bubble.className;
}

@Directive({ selector: "div[accButtonGroup]", standalone: true, host: { "[class]": "componentClass", "role": "group" } })
export class AccButtonGroup {
  protected readonly componentClass = componentParts.ButtonGroup.className;
}

@Directive({ selector: "div[accCalendar]", standalone: true, host: { "(acc-change)": "emitChange($event)", "[class]": "componentClass" } })
export class AccCalendar {
  protected readonly componentClass = componentParts.Calendar.className;
  readonly valueChange = output<string>();

  protected emitChange(event: Event) {
    if (event.target === event.currentTarget) this.valueChange.emit((event as ComponentValueEvent).detail.value);
  }

  constructor() { connectBehavior("calendar"); }
}

@Directive({ selector: "section[accCard]", standalone: true, host: { "[class]": "componentClass" } })
export class AccCard {
  protected readonly componentClass = componentParts.Card.className;
}

@Directive({ selector: "section[accCarousel]", standalone: true, host: { "[class]": "componentClass" } })
export class AccCarousel {
  protected readonly componentClass = componentParts.Carousel.className;
  constructor() { connectBehavior("carousel"); }
}

@Directive({ selector: "figure[accChart]", standalone: true, host: { "[class]": "componentClass" } })
export class AccChart {
  protected readonly componentClass = componentParts.Chart.className;
}

@Directive({ selector: "input[accCheckbox]", standalone: true, host: { "[class]": "componentClass", "type": "checkbox" } })
export class AccCheckbox {
  protected readonly componentClass = componentParts.Checkbox.className;
}

@Directive({ selector: "div[accCodeBlock]", standalone: true, host: { "[class]": "componentClass" } })
export class AccCodeBlock {
  protected readonly componentClass = componentParts.CodeBlock.className;
  constructor() { connectBehavior("codeBlock"); }
}

@Directive({ selector: "details[accCollapsible]", standalone: true, host: { "[class]": "componentClass" } })
export class AccCollapsible {
  protected readonly componentClass = componentParts.Collapsible.className;
}

@Directive({ selector: "div[accCombobox]", standalone: true, host: { "(acc-change)": "emitChange($event)", "[class]": "componentClass" } })
export class AccCombobox {
  protected readonly componentClass = componentParts.Combobox.className;
  readonly valueChange = output<string>();

  protected emitChange(event: Event) {
    if (event.target === event.currentTarget) this.valueChange.emit((event as ComponentValueEvent).detail.value);
  }

  constructor() { connectBehavior("combobox"); }
}

@Directive({ selector: "div[accCommand]", standalone: true, host: { "(acc-change)": "emitChange($event)", "[class]": "componentClass" } })
export class AccCommand {
  protected readonly componentClass = componentParts.Command.className;
  readonly valueChange = output<string>();

  protected emitChange(event: Event) {
    if (event.target === event.currentTarget) this.valueChange.emit((event as ComponentValueEvent).detail.value);
  }

  constructor() { connectBehavior("combobox"); }
}

@Directive({ selector: "div[accContextMenu]", standalone: true, host: { "[class]": "componentClass" } })
export class AccContextMenu {
  protected readonly componentClass = componentParts.ContextMenu.className;
  constructor() { connectBehavior("contextMenu"); }
}

@Directive({ selector: "input[accDatePicker]", standalone: true, host: { "[class]": "componentClass", "type": "date" } })
export class AccDatePicker {
  protected readonly componentClass = componentParts.DatePicker.className;
}

@Directive({ selector: "dialog[accDialog]", standalone: true, host: { "[class]": "componentClass" } })
export class AccDialog {
  protected readonly componentClass = componentParts.Dialog.className;
  constructor() { connectBehavior("dialog"); }
}

@Directive({ selector: "div[accDirection]", standalone: true, host: { "[class]": "componentClass", "dir": "ltr" } })
export class AccDirection {
  protected readonly componentClass = componentParts.Direction.className;
}

@Directive({ selector: "dialog[accDrawer]", standalone: true, host: { "[class]": "componentClass" } })
export class AccDrawer {
  protected readonly componentClass = componentParts.Drawer.className;
  constructor() { connectBehavior("dialog"); }
}

@Directive({ selector: "div[accDropdownMenu]", standalone: true, host: { "[class]": "componentClass" } })
export class AccDropdownMenu {
  protected readonly componentClass = componentParts.DropdownMenu.className;
  constructor() { connectBehavior("menu"); }
}

@Directive({ selector: "div[accEmpty]", standalone: true, host: { "[class]": "componentClass" } })
export class AccEmpty {
  protected readonly componentClass = componentParts.Empty.className;
}

@Directive({ selector: "div[accField]", standalone: true, host: { "[class]": "componentClass" } })
export class AccField {
  protected readonly componentClass = componentParts.Field.className;
}

@Directive({ selector: "div[accHoverCard]", standalone: true, host: { "[class]": "componentClass" } })
export class AccHoverCard {
  protected readonly componentClass = componentParts.HoverCard.className;
  constructor() { connectBehavior("hoverCard"); }
}

@Directive({ selector: "input[accInput]", standalone: true, host: { "[class]": "componentClass" } })
export class AccInput {
  protected readonly componentClass = componentParts.Input.className;
}

@Directive({ selector: "div[accInputGroup]", standalone: true, host: { "[class]": "componentClass" } })
export class AccInputGroup {
  protected readonly componentClass = componentParts.InputGroup.className;
}

@Directive({ selector: "input[accInputOTP]", standalone: true, host: { "[class]": "componentClass", "autocomplete": "one-time-code", "inputmode": "numeric" } })
export class AccInputOTP {
  protected readonly componentClass = componentParts.InputOTP.className;
  constructor() { connectBehavior("otp"); }
}

@Directive({ selector: "div[accItem]", standalone: true, host: { "[class]": "componentClass" } })
export class AccItem {
  protected readonly componentClass = componentParts.Item.className;
}

@Directive({ selector: "kbd[accKbd]", standalone: true, host: { "[class]": "componentClass" } })
export class AccKbd {
  protected readonly componentClass = componentParts.Kbd.className;
}

@Directive({ selector: "label[accLabel]", standalone: true, host: { "[class]": "componentClass" } })
export class AccLabel {
  protected readonly componentClass = componentParts.Label.className;
}

@Directive({ selector: "mark[accMarker]", standalone: true, host: { "[class]": "componentClass" } })
export class AccMarker {
  protected readonly componentClass = componentParts.Marker.className;
}

@Directive({ selector: "div[accMenubar]", standalone: true, host: { "[class]": "componentClass" } })
export class AccMenubar {
  protected readonly componentClass = componentParts.Menubar.className;
  constructor() { connectBehavior("menu"); }
}

@Directive({ selector: "article[accMessage]", standalone: true, host: { "[class]": "componentClass" } })
export class AccMessage {
  protected readonly componentClass = componentParts.Message.className;
}

@Directive({ selector: "div[accMessageScroller]", standalone: true, host: { "[class]": "componentClass", "tabindex": "0" } })
export class AccMessageScroller {
  protected readonly componentClass = componentParts.MessageScroller.className;
  constructor() { connectBehavior("messageScroller"); }
}

@Directive({ selector: "select[accNativeSelect]", standalone: true, host: { "[class]": "componentClass" } })
export class AccNativeSelect {
  protected readonly componentClass = componentParts.NativeSelect.className;
}

@Directive({ selector: "nav[accNavigationMenu]", standalone: true, host: { "[class]": "componentClass" } })
export class AccNavigationMenu {
  protected readonly componentClass = componentParts.NavigationMenu.className;
}

@Directive({ selector: "nav[accPagination]", standalone: true, host: { "[class]": "componentClass" } })
export class AccPagination {
  protected readonly componentClass = componentParts.Pagination.className;
}

@Directive({ selector: "div[accPopover]", standalone: true, host: { "[class]": "componentClass" } })
export class AccPopover {
  protected readonly componentClass = componentParts.Popover.className;
}

@Directive({ selector: "progress[accProgress]", standalone: true, host: { "[class]": "componentClass" } })
export class AccProgress {
  protected readonly componentClass = componentParts.Progress.className;
}

@Directive({ selector: "form[accQuestionnaire]", standalone: true, host: { "[class]": "componentClass" } })
export class AccQuestionnaire {
  protected readonly componentClass = componentParts.Questionnaire.className;
  constructor() { connectBehavior("questionnaire"); }
}

@Directive({ selector: "fieldset[accRadioGroup]", standalone: true, host: { "[class]": "componentClass" } })
export class AccRadioGroup {
  protected readonly componentClass = componentParts.RadioGroup.className;
}

@Directive({ selector: "div[accResizable]", standalone: true, host: { "[class]": "componentClass" } })
export class AccResizable {
  protected readonly componentClass = componentParts.Resizable.className;
  constructor() { connectBehavior("resizable"); }
}

@Directive({ selector: "div[accScrollArea]", standalone: true, host: { "[class]": "componentClass", "tabindex": "0" } })
export class AccScrollArea {
  protected readonly componentClass = componentParts.ScrollArea.className;
}

@Directive({ selector: "select[accSelect]", standalone: true, host: { "[class]": "componentClass" } })
export class AccSelect {
  protected readonly componentClass = componentParts.Select.className;
}

@Directive({ selector: "hr[accSeparator]", standalone: true, host: { "[class]": "componentClass" } })
export class AccSeparator {
  protected readonly componentClass = componentParts.Separator.className;
}

@Directive({ selector: "dialog[accSheet]", standalone: true, host: { "[class]": "componentClass" } })
export class AccSheet {
  protected readonly componentClass = componentParts.Sheet.className;
  constructor() { connectBehavior("dialog"); }
}

@Directive({ selector: "aside[accSidebar]", standalone: true, host: { "[class]": "componentClass" } })
export class AccSidebar {
  protected readonly componentClass = componentParts.Sidebar.className;
}

@Directive({ selector: "button[accSidebarTrigger]", standalone: true, host: { "[class]": "componentClass", type: "button" } })
export class AccSidebarTrigger {
  protected readonly componentClass = componentParts.SidebarTrigger.className;
  constructor() { connectBehavior("sidebarTrigger"); }
}

@Directive({ selector: "div[accSkeleton]", standalone: true, host: { "[class]": "componentClass", "aria-hidden": "true" } })
export class AccSkeleton {
  protected readonly componentClass = componentParts.Skeleton.className;
}

@Directive({ selector: "input[accSlider]", standalone: true, host: { "[class]": "componentClass", "type": "range" } })
export class AccSlider {
  protected readonly componentClass = componentParts.Slider.className;
}

@Directive({ selector: "span[accSpinner]", standalone: true, host: { "[class]": "componentClass", "role": "status" } })
export class AccSpinner {
  protected readonly componentClass = componentParts.Spinner.className;
}

@Directive({ selector: "input[accSwitch]", standalone: true, host: { "[class]": "componentClass", "type": "checkbox", "role": "switch" } })
export class AccSwitch {
  protected readonly componentClass = componentParts.Switch.className;
}

@Directive({ selector: "table[accTable]", standalone: true, host: { "[class]": "componentClass" } })
export class AccTable {
  protected readonly componentClass = componentParts.Table.className;
}

@Directive({ selector: "div[accTabs]", standalone: true, host: { "[class]": "componentClass" } })
export class AccTabs {
  protected readonly componentClass = componentParts.Tabs.className;
  constructor() { connectBehavior("tabs"); }
}

@Directive({ selector: "textarea[accTextarea]", standalone: true, host: { "[class]": "componentClass" } })
export class AccTextarea {
  protected readonly componentClass = componentParts.Textarea.className;
}

@Directive({ selector: "div[accToast]", standalone: true, host: { "(acc-dismiss)": "emitChange($event)", "[class]": "componentClass", "role": "status" } })
export class AccToast {
  protected readonly componentClass = componentParts.Toast.className;
  readonly dismissed = output<void>();

  protected emitChange(event: Event) {
    if (event.target === event.currentTarget) this.dismissed.emit();
  }

  constructor() { connectBehavior("toast"); }
}

@Directive({ selector: "button[accToggle]", standalone: true, host: { "(acc-change)": "emitChange($event)", "[class]": "componentClass", "type": "button" } })
export class AccToggle {
  protected readonly componentClass = componentParts.Toggle.className;
  readonly valueChange = output<string>();

  protected emitChange(event: Event) {
    if (event.target === event.currentTarget) this.valueChange.emit((event as ComponentValueEvent).detail.value);
  }

  constructor() { connectBehavior("toggle"); }
}

@Directive({ selector: "div[accToggleGroup]", standalone: true, host: { "(acc-change)": "emitChange($event)", "[class]": "componentClass", "role": "group" } })
export class AccToggleGroup {
  protected readonly componentClass = componentParts.ToggleGroup.className;
  readonly valueChange = output<string>();

  protected emitChange(event: Event) {
    if (event.target === event.currentTarget) this.valueChange.emit((event as ComponentValueEvent).detail.value);
  }

  constructor() { connectBehavior("toggleGroup"); }
}

@Directive({ selector: "span[accTooltip]", standalone: true, host: { "[class]": "componentClass" } })
export class AccTooltip {
  protected readonly componentClass = componentParts.Tooltip.className;
  constructor() { connectBehavior("tooltip"); }
}

@Directive({ selector: "details[accTrace]", standalone: true, host: { "[class]": "componentClass" } })
export class AccTrace {
  protected readonly componentClass = componentParts.Trace.className;
}

@Directive({ selector: "div[accTypography]", standalone: true, host: { "[class]": "componentClass" } })
export class AccTypography {
  protected readonly componentClass = componentParts.Typography.className;
}

@Directive({ selector: "details[accAccordionItem]", standalone: true, host: { "[class]": "componentClass" } })
export class AccAccordionItem {
  protected readonly componentClass = componentParts.AccordionItem.className;
}

@Directive({ selector: "summary[accAccordionTrigger]", standalone: true, host: { "[class]": "componentClass" } })
export class AccAccordionTrigger {
  protected readonly componentClass = componentParts.AccordionTrigger.className;
}

@Directive({ selector: "h3[accAlertTitle]", standalone: true, host: { "[class]": "componentClass" } })
export class AccAlertTitle {
  protected readonly componentClass = componentParts.AlertTitle.className;
}

@Directive({ selector: "div[accAlertDescription]", standalone: true, host: { "[class]": "componentClass" } })
export class AccAlertDescription {
  protected readonly componentClass = componentParts.AlertDescription.className;
}

@Directive({ selector: "div[accAttachmentMedia]", standalone: true, host: { "[class]": "componentClass" } })
export class AccAttachmentMedia {
  protected readonly componentClass = componentParts.AttachmentMedia.className;
}

@Directive({ selector: "div[accAttachmentContent]", standalone: true, host: { "[class]": "componentClass" } })
export class AccAttachmentContent {
  protected readonly componentClass = componentParts.AttachmentContent.className;
}

@Directive({ selector: "div[accAttachmentActions]", standalone: true, host: { "[class]": "componentClass" } })
export class AccAttachmentActions {
  protected readonly componentClass = componentParts.AttachmentActions.className;
}

@Directive({ selector: "div[accAttachmentGroup]", standalone: true, host: { "[class]": "componentClass", "tabindex": "0" } })
export class AccAttachmentGroup {
  protected readonly componentClass = componentParts.AttachmentGroup.className;
}

@Directive({ selector: "img[accAvatarImage]", standalone: true, host: { "[class]": "componentClass" } })
export class AccAvatarImage {
  protected readonly componentClass = componentParts.AvatarImage.className;
}

@Directive({ selector: "span[accAvatarFallback]", standalone: true, host: { "[class]": "componentClass", "aria-hidden": "true" } })
export class AccAvatarFallback {
  protected readonly componentClass = componentParts.AvatarFallback.className;
}

@Directive({ selector: "ol[accBreadcrumbList]", standalone: true, host: { "[class]": "componentClass" } })
export class AccBreadcrumbList {
  protected readonly componentClass = componentParts.BreadcrumbList.className;
}

@Directive({ selector: "li[accBreadcrumbItem]", standalone: true, host: { "[class]": "componentClass" } })
export class AccBreadcrumbItem {
  protected readonly componentClass = componentParts.BreadcrumbItem.className;
}

@Directive({ selector: "a[accBreadcrumbLink]", standalone: true, host: { "[class]": "componentClass" } })
export class AccBreadcrumbLink {
  protected readonly componentClass = componentParts.BreadcrumbLink.className;
}

@Directive({ selector: "span[accBreadcrumbPage]", standalone: true, host: { "[class]": "componentClass", "aria-current": "page" } })
export class AccBreadcrumbPage {
  protected readonly componentClass = componentParts.BreadcrumbPage.className;
}

@Directive({ selector: "header[accCardHeader]", standalone: true, host: { "[class]": "componentClass" } })
export class AccCardHeader {
  protected readonly componentClass = componentParts.CardHeader.className;
}

@Directive({ selector: "h3[accCardTitle]", standalone: true, host: { "[class]": "componentClass" } })
export class AccCardTitle {
  protected readonly componentClass = componentParts.CardTitle.className;
}

@Directive({ selector: "p[accCardDescription]", standalone: true, host: { "[class]": "componentClass" } })
export class AccCardDescription {
  protected readonly componentClass = componentParts.CardDescription.className;
}

@Directive({ selector: "div[accCardContent]", standalone: true, host: { "[class]": "componentClass" } })
export class AccCardContent {
  protected readonly componentClass = componentParts.CardContent.className;
}

@Directive({ selector: "footer[accCardFooter]", standalone: true, host: { "[class]": "componentClass" } })
export class AccCardFooter {
  protected readonly componentClass = componentParts.CardFooter.className;
}

@Directive({ selector: "div[accCarouselTrack]", standalone: true, host: { "[class]": "componentClass", "data-acc-track": "", "tabindex": "0" } })
export class AccCarouselTrack {
  protected readonly componentClass = componentParts.CarouselTrack.className;
}

@Directive({ selector: "div[accCarouselItem]", standalone: true, host: { "[class]": "componentClass" } })
export class AccCarouselItem {
  protected readonly componentClass = componentParts.CarouselItem.className;
}

@Directive({ selector: "div[accChartBars]", standalone: true, host: { "[class]": "componentClass" } })
export class AccChartBars {
  protected readonly componentClass = componentParts.ChartBars.className;
}

@Directive({ selector: "meter[accChartBar]", standalone: true, host: { "[class]": "componentClass" } })
export class AccChartBar {
  protected readonly componentClass = componentParts.ChartBar.className;
}

@Directive({ selector: "pre[accCodeBlockContent]", standalone: true, host: { "[class]": "componentClass" } })
export class AccCodeBlockContent {
  protected readonly componentClass = componentParts.CodeBlockContent.className;
}

@Directive({ selector: "button[accCodeBlockCopy]", standalone: true, host: { "[class]": "componentClass", "data-acc-copy": "", "type": "button" } })
export class AccCodeBlockCopy {
  protected readonly componentClass = componentParts.CodeBlockCopy.className;
}

@Directive({ selector: "input[accComboboxInput]", standalone: true, host: { "[class]": "componentClass", "data-acc-search": "", "autocomplete": "off" } })
export class AccComboboxInput {
  protected readonly componentClass = componentParts.ComboboxInput.className;
}

@Directive({ selector: "div[accComboboxOptions]", standalone: true, host: { "[class]": "componentClass", "data-acc-options": "" } })
export class AccComboboxOptions {
  protected readonly componentClass = componentParts.ComboboxOptions.className;
}

@Directive({ selector: "button[accComboboxOption]", standalone: true, host: { "[class]": "componentClass", "data-acc-option": "", "type": "button" } })
export class AccComboboxOption {
  protected readonly componentClass = componentParts.ComboboxOption.className;
}

@Directive({ selector: "h2[accDialogTitle]", standalone: true, host: { "[class]": "componentClass" } })
export class AccDialogTitle {
  protected readonly componentClass = componentParts.DialogTitle.className;
}

@Directive({ selector: "p[accDialogDescription]", standalone: true, host: { "[class]": "componentClass" } })
export class AccDialogDescription {
  protected readonly componentClass = componentParts.DialogDescription.className;
}

@Directive({ selector: "button[accDialogClose]", standalone: true, host: { "[class]": "componentClass", "type": "button", "data-acc-close": "" } })
export class AccDialogClose {
  protected readonly componentClass = componentParts.DialogClose.className;
}

@Directive({ selector: "button[accDialogTrigger]", standalone: true, host: { "[class]": "componentClass", "type": "button" } })
export class AccDialogTrigger {
  protected readonly componentClass = componentParts.DialogTrigger.className;
  constructor() { connectBehavior("dialogTrigger"); }
}

@Directive({ selector: "div[accDropdownMenuContent]", standalone: true, host: { "[class]": "componentClass", "popover": "auto", "data-acc-menu": "" } })
export class AccDropdownMenuContent {
  protected readonly componentClass = componentParts.DropdownMenuContent.className;
}

@Directive({ selector: "button[accDropdownMenuTrigger]", standalone: true, host: { "[class]": "componentClass", "type": "button" } })
export class AccDropdownMenuTrigger {
  protected readonly componentClass = componentParts.DropdownMenuTrigger.className;
  constructor() { connectBehavior("popoverTrigger"); }
}

@Directive({ selector: "button[accMenuItem]", standalone: true, host: { "[class]": "componentClass", "type": "button", "data-acc-menu-item": "" } })
export class AccMenuItem {
  protected readonly componentClass = componentParts.MenuItem.className;
}

@Directive({ selector: "p[accFieldDescription]", standalone: true, host: { "[class]": "componentClass" } })
export class AccFieldDescription {
  protected readonly componentClass = componentParts.FieldDescription.className;
}

@Directive({ selector: "p[accFieldError]", standalone: true, host: { "[class]": "componentClass" } })
export class AccFieldError {
  protected readonly componentClass = componentParts.FieldError.className;
}

@Directive({ selector: "span[accInputGroupAddon]", standalone: true, host: { "[class]": "componentClass" } })
export class AccInputGroupAddon {
  protected readonly componentClass = componentParts.InputGroupAddon.className;
}

@Directive({ selector: "div[accMessageContent]", standalone: true, host: { "[class]": "componentClass" } })
export class AccMessageContent {
  protected readonly componentClass = componentParts.MessageContent.className;
}

@Directive({ selector: "div[accMessageActions]", standalone: true, host: { "[class]": "componentClass" } })
export class AccMessageActions {
  protected readonly componentClass = componentParts.MessageActions.className;
}

@Directive({ selector: "div[accPopoverContent]", standalone: true, host: { "[class]": "componentClass", "popover": "auto" } })
export class AccPopoverContent {
  protected readonly componentClass = componentParts.PopoverContent.className;
}

@Directive({ selector: "button[accPopoverTrigger]", standalone: true, host: { "[class]": "componentClass", "type": "button" } })
export class AccPopoverTrigger {
  protected readonly componentClass = componentParts.PopoverTrigger.className;
  constructor() { connectBehavior("popoverTrigger"); }
}

@Directive({ selector: "fieldset[accQuestionnaireStep]", standalone: true, host: { "[class]": "componentClass" } })
export class AccQuestionnaireStep {
  protected readonly componentClass = componentParts.QuestionnaireStep.className;
}

@Directive({ selector: "button[accResizableHandle]", standalone: true, host: { "[class]": "componentClass", "type": "button", "data-acc-handle": "", "role": "separator" } })
export class AccResizableHandle {
  protected readonly componentClass = componentParts.ResizableHandle.className;
}

@Directive({ selector: "div[accTabList]", standalone: true, host: { "[class]": "componentClass", "role": "tablist" } })
export class AccTabList {
  protected readonly componentClass = componentParts.TabList.className;
}

@Directive({ selector: "button[accTab]", standalone: true, host: { "[class]": "componentClass", "role": "tab", "type": "button" } })
export class AccTab {
  protected readonly componentClass = componentParts.Tab.className;
}

@Directive({ selector: "div[accTabPanel]", standalone: true, host: { "[class]": "componentClass", "role": "tabpanel" } })
export class AccTabPanel {
  protected readonly componentClass = componentParts.TabPanel.className;
}

@Directive({ selector: "button[accToastClose]", standalone: true, host: { "[class]": "componentClass", "type": "button", "data-acc-dismiss": "" } })
export class AccToastClose {
  protected readonly componentClass = componentParts.ToastClose.className;
}

@Directive({ selector: "span[accTooltipContent]", standalone: true, host: { "[class]": "componentClass", "role": "tooltip" } })
export class AccTooltipContent {
  protected readonly componentClass = componentParts.TooltipContent.className;
}

@Directive({ selector: "summary[accTraceSummary]", standalone: true, host: { "[class]": "componentClass" } })
export class AccTraceSummary {
  protected readonly componentClass = componentParts.TraceSummary.className;
}
