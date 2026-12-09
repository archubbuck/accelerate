# Accelerate UI component catalog

Accelerate implements the 66 entries in the [shadcn/ui Components index](https://ui.shadcn.com/docs/components) with its own theme, public APIs, and shared interaction code. Install Accelerate and the framework adapter you use. Components use native HTML where possible and support the same markup and interaction contracts across React and Angular.

```sh
npm install @acceleratorsdk/ui @acceleratorsdk/react
# For Angular
npm install @acceleratorsdk/ui @acceleratorsdk/angular
```

Import `@acceleratorsdk/ui/theme.css` once, and wrap the UI with `class="acc-theme"` (React `className`). Set `data-theme="dark"` for the dark theme. Import `@acceleratorsdk/ui/data-table.css` when using the managed table. This guide covers the public Components index. The separate AI Elements collection has its own catalog.

## React

Import from `@acceleratorsdk/react/components`. Catalog components accept the props of their native elements, pass through ARIA and data attributes, and forward their DOM refs.

```tsx
import { Tab, TabList, TabPanel, Tabs } from "@acceleratorsdk/react/components";

export function AccountTabs() {
  return (
    <Tabs>
      <TabList aria-label="Account settings">
        <Tab id="t-profile" aria-controls="profile" aria-selected="true">Profile</Tab>
        <Tab id="t-billing" aria-controls="billing">Billing</Tab>
      </TabList>
      <TabPanel id="profile" aria-labelledby="t-profile" tabIndex={0}>Profile settings</TabPanel>
      <TabPanel id="billing" aria-labelledby="t-billing" tabIndex={0} hidden>Billing settings</TabPanel>
    </Tabs>
  );
}
```

## Angular

Import the relevant standalone directives from `@acceleratorsdk/angular/components`, add them to your component's `imports`, and apply them to their native elements. For example, import `AccTabs`, `AccTabList`, `AccTab`, and `AccTabPanel` for the following template.

```html
<div accTabs>
  <div accTabList aria-label="Account settings">
    <button accTab id="t-profile" aria-controls="profile" aria-selected="true">Profile</button>
    <button accTab id="t-billing" aria-controls="billing">Billing</button>
  </div>
  <div accTabPanel id="profile" aria-labelledby="t-profile" tabindex="0">Profile settings</div>
  <div accTabPanel id="billing" aria-labelledby="t-billing" tabindex="0" hidden>Billing settings</div>
</div>
```

The examples use fixed IDs for readability. Supply page-unique IDs for each instance. In plain HTML, use the tags, classes and default attributes exported as `componentParts` from `@acceleratorsdk/ui/components`. Call `attachComponentBehavior` for entries with a behavior after adding them to the DOM. Keep and call its cleanup function when removing an instance. React and Angular handle this lifecycle automatically.

## Component mapping

The Angular import uses the React name prefixed with `Acc`, except for the managed table. The host column shows the native tag for Angular attributes. Common overlay parts compose across component families.

| Reference | React export | Angular host | Composition and behavior |
| --- | --- | --- | --- |
| Accordion | `Accordion` | `div` | Direct children are `AccordionItem` details elements, each with an `AccordionTrigger` summary. Set `data-multiple` to allow concurrent open items. |
| Alert | `Alert` | `div` | Use `AlertTitle` and `AlertDescription`. Set `data-tone` to `error`, `warning`, or `success`. Use `role="alert"` for urgent announcements. |
| Alert Dialog | `AlertDialog` | `dialog` | Use `DialogTrigger`, `DialogTitle`, `DialogDescription`, and `DialogClose`. Give the least destructive action initial focus when appropriate. |
| Aspect Ratio | `AspectRatio` | `div` | Defaults to 16:9. Override `--acc-aspect-ratio` with a CSS ratio. |
| Attachment | `Attachment` | `article` | Compose with `AttachmentMedia`, `AttachmentContent`, `AttachmentActions`, and `Progress`. Wrap several attachments in `AttachmentGroup` for horizontal snap scrolling. |
| Avatar | `Avatar` | `span` | Compose `AvatarImage` and `AvatarFallback`. Supply an accessible name through adjacent text or the avatar's label. |
| Badge | `Badge` | `span` | Optional `data-variant="primary"` for greater emphasis. |
| Breadcrumb | `Breadcrumb` | `nav` | Add a label and compose `BreadcrumbList`, `BreadcrumbItem`, `BreadcrumbLink`, and `BreadcrumbPage`. |
| Bubble | `Bubble` | `div` | Wrap conversational content, including links and formatted text. |
| Button | `Button` | `button` | Choose `primary`, `secondary`, `outline`, `ghost`, `destructive`, or `link`. Optional sizes are `sm`, `lg`, and `icon`. |
| Button Group | `ButtonGroup` | `div` | Compose buttons under a group label. Set `data-orientation="vertical"` to stack them. |
| Calendar | `Calendar` | `div` | Use an empty host. Set initial `data-value`, `data-min`, and `data-max` as ISO dates and optional `data-week-starts-on` from 0 (Sunday) to 6. Locale comes from the nearest `lang`. Selection is reported as an ISO date. |
| Card | `Card` | `section` | Compose `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, and `CardFooter`. |
| Carousel | `Carousel` | `section` | Place `CarouselItem` elements inside `CarouselTrack`. Add buttons with `data-acc-slide="previous"` and `data-acc-slide="next"`. The track supports touch and keyboard scrolling. |
| Chart | `Chart` | `figure` | Compose a `figcaption` and `ChartPlot` (Angular `<acc-chart-plot>`) for bar, line or area charts with a legend and an accessible data table. Use `ChartBars` and labeled `ChartBar` meters for simple comparisons, or provide a custom chart renderer. |
| Checkbox | `Checkbox` | `input` | Native checkbox including form submission, disabled state and indeterminate DOM property. |
| Code Block | `CodeBlock` | `div` | Add `CodeBlockContent` containing a `code` element. Style authored syntax spans with `data-token="keyword"`, `comment`, or `string`. Optional `CodeBlockCopy` copies text and updates a `role="status"` element with `data-acc-copy-status`. |
| Collapsible | `Collapsible` | `details` | Add a native `summary` and disclosure content. |
| Combobox | `Combobox` | `div` | Compose a labeled `ComboboxInput`, a uniquely identified `ComboboxOptions`, and valued `ComboboxOption` buttons. Filters by the option text or `data-label`. Reports the selected option value. |
| Command | `Command` | `div` | Uses the combobox parts for a searchable action list. Use it inside `Dialog` for a command palette. |
| Context Menu | `ContextMenu` | `div` | Add a focusable target and `DropdownMenuContent` containing `MenuItem` buttons. The platform context menu gesture opens it at the pointer or target. |
| Data Table | `ManagedDataTable` | `<acc-data-table>` | Angular imports `AccDataTable`. Pass the caption, columns and rows for the shared toolbar with sorting, grouping, filtering, row coloring, and column visibility. React's existing `DataTable` continues to support authored table markup. |
| Date Picker | `DatePicker` | `input` | Native date control including min/max, validation, and form submission. Pair `Calendar` with `Popover` when a consistent month view is desired. |
| Dialog | `Dialog` | `dialog` | Target its ID with `DialogTrigger aria-controls`. Label the dialog via `aria-labelledby` and optionally `aria-describedby`. Use `DialogClose` or a native `method="dialog"` form. |
| Direction | `Direction` | `div` | Set `dir="rtl"`, `"ltr"`, or `"auto"`. The direction is inherited by descendants. |
| Drawer | `Drawer` | `dialog` | Bottom-aligned modal using the dialog parts. |
| Dropdown Menu | `DropdownMenu` | `div` | Compose a `DropdownMenuTrigger` with `aria-controls`, matching `DropdownMenuContent`, and `MenuItem` buttons. Supports arrow keys, Home, End, Escape and disabled items. |
| Empty | `Empty` | `div` | Compose a heading, description, and optional action. |
| Field | `Field` | `div` | Compose `Label`, control, `FieldDescription` and `FieldError`. Associate help and error IDs with the control. `FormField` remains available for its existing high-level API. |
| Hover Card | `HoverCard` | `div` | Place a link or button before `PopoverContent`. Pointer and focus reveal the preview. Keep essential content accessible through the trigger. |
| Input | `Input` | `input` | Native input; passes through type, value, name, validation, disabled state and form bindings. |
| Input Group | `InputGroup` | `div` | Compose controls with `InputGroupAddon` or labeled action buttons. |
| Input OTP | `InputOTP` | `input` | Set `maxlength` and a label. Supports native one-time-code autofill and paste. Numeric mode strips non-digits; set `inputmode="text"` for alphanumeric codes. |
| Item | `Item` | `div` | Align media, text and actions. Use a native link or button for the primary action. |
| Kbd | `Kbd` | `kbd` | Marks an input key or keyboard shortcut. |
| Label | `Label` | `label` | Associate the label with its form control. |
| Marker | `Marker` | `mark` | Highlights a relevant text range such as a search match. |
| Menubar | `Menubar` | `div` | Compose multiple menu triggers and matching content. Left and right arrows move between triggers. |
| Message | `Message` | `article` | Compose `MessageContent`, `Bubble`, and `MessageActions`. Use `data-side="end"` for an outgoing message. |
| Message Scroller | `MessageScroller` | `div` | Follows new content while the reader is at the bottom. Scrolling up pauses following and `data-at-end` reflects the scrolling state. |
| Native Select | `NativeSelect` | `select` | Compose native options and option groups. |
| Navigation Menu | `NavigationMenu` | `nav` | Provide a label and compose links or disclosure sections. |
| Pagination | `Pagination` | `nav` | Provide a label and links or buttons. Mark the active page with `aria-current="page"`. State and routing belong to the consumer. |
| Popover | `Popover` | `div` | Pair `PopoverTrigger aria-controls` with a matching `PopoverContent id`. The browser provides dismissal and top-layer stacking. |
| Progress | `Progress` | `progress` | Supply a label, value and max. Omit value for indeterminate progress. |
| Questionnaire | `Questionnaire` | `form` | Compose `QuestionnaireStep` fieldsets with legends and native fields. Mark controls with `data-acc-step="previous"`, `"next"`, or `"submit"`; set Previous and Next to `type="button"`. Add `Progress` with `data-acc-step-progress` for optional progress tracking. |
| Radio Group | `RadioGroup` | `fieldset` | Use a legend plus same-name native radio buttons. |
| Resizable | `Resizable` | `div` | Place `ResizableHandle` between two direct child panels. Set `data-min`, `data-max` and `data-size` as percentages. Use `data-orientation="vertical"` and a definite height for stacked panels. |
| Scroll Area | `ScrollArea` | `div` | Label the region and set `--acc-scroll-height` to customize the maximum block size. |
| Select | `Select` | `select` | Accelerate-styled pick list with platform keyboard, labels and form behavior. Browsers that support customizable select also style the options popup. Use `Combobox` for text filtering. |
| Separator | `Separator` | `hr` | Separates adjacent document sections. |
| Sheet | `Sheet` | `dialog` | Side-aligned modal using the dialog parts. Set `data-side="start"` to switch sides. |
| Sidebar | `Sidebar` | `aside` | Compose navigation or tools. `SidebarTrigger aria-controls` toggles the matching ID, including an initially hidden sidebar. |
| Skeleton | `Skeleton` | `div` | Decorative loading placeholder. Size it with CSS and put loading status on the containing region. |
| Slider | `Slider` | `input` | Native single-thumb range control with min, max, step and value. |
| Spinner | `Spinner` | `span` | Supply an `aria-label`. The animation respects reduced motion. |
| Switch | `Switch` | `input` | Styled checkbox announced as a switch, with native form and disabled behavior. |
| Table | `Table` | `table` | Compose semantic caption, head, body, rows and cells. Wrap in a named `ScrollArea` when horizontal scrolling is needed. |
| Tabs | `Tabs` | `div` | Compose `TabList`, `Tab`, and `TabPanel`. Link tabs to panels with IDs, `aria-controls` and `aria-labelledby`. Arrow keys follow list orientation and page direction. |
| Textarea | `Textarea` | `textarea` | Native multiline input with form, validation and resize behavior. |
| Toast | `Toast` | `div` | Compose `ToastClose` for dismissal. Optional `data-duration` sets the timeout in milliseconds. Hover or focus pauses dismissal. |
| Toggle | `Toggle` | `button` | Uses `aria-pressed` and reports the next pressed state as `"true"` or `"false"`. |
| Toggle Group | `ToggleGroup` | `div` | Compose valued `Toggle` buttons. Use `data-multiple` for independent selection and `data-orientation="vertical"` for vertical navigation. Reports the activated button value. |
| Tooltip | `Tooltip` | `span` | Link a focusable trigger to `TooltipContent` with `aria-describedby`. Focus and hover reveal it. Escape dismisses it. |
| Trace | `Trace` | `details` | Compose a `TraceSummary` and an ordered list of operations, optionally using nested details for output and status. |
| Typography | `Typography` | `div` | Styles authored headings, paragraphs, lists, blockquotes and links. |

React calendar, combobox, command and toggles expose `onValueChange`. The corresponding Angular directives expose `(valueChange)`. Plain HTML can listen for the bubbling `acc-change` event whose `detail.value` contains the string value. Toast exposes `onDismiss` in React, `(dismissed)` in Angular, and `acc-dismiss` in plain HTML. Use native form events and framework form bindings for `Input`, `Select`, `DatePicker`, `Checkbox`, `Switch`, `Slider`, and related controls.

The popover and menu APIs use the native Popover API. Browser support for native dialogs, popovers and date controls determines their platform behavior. Clipboard copy requires a browser context with clipboard access.

## Annotation toolbar

Mount the toolbar once near the root of a development or review build, inside
the `acc-theme` container. Load the theme and toolbar styles globally. The
toolbar starts collapsed at the bottom of the viewport.

```tsx
// React
import "@acceleratorsdk/ui/theme.css";
import "@acceleratorsdk/ui/annotation-toolbar.css";
import { AnnotationToolbar } from "@acceleratorsdk/react/components";

// Inside the themed app shell
{showReviewTools && <AnnotationToolbar />}
```

```ts
// Angular. Add both CSS files above to your global build styles.
import { AccAnnotationToolbar } from "@acceleratorsdk/angular/components";

// Add AccAnnotationToolbar to the standalone component's imports.
```

```html
<!-- Inside the themed app shell -->
@if (showReviewTools) {
  <acc-annotation-toolbar />
}
```

Browser apps can also call `mountAnnotationToolbar(host)` from
`@acceleratorsdk/ui/annotation-toolbar` and invoke the returned cleanup function
when removing the host.

| Target | How to annotate |
| --- | --- |
| Page | Choose **Page** and enter a comment for the current route. |
| Element | Choose **Element**, then click or focus an element and press Enter. |
| Region | Choose **Region** and drag a rectangle. Use the arrow keys to move the keyboard rectangle, Shift + arrow keys to resize it, and Enter to confirm. |
| Group | Choose **Group**, toggle two or more elements, and select **Use selection**. |

When selecting an element, region, or group, use **Move bar** to move the compact
selection controls out of the way of a target.

Add comments as you review the page. Select a saved target in the list to show
its outline, or remove its comment. **Copy AI prompt** copies the saved comments
with each route, viewport, scroll offset, and target. Paste the result into a
coding assistant with access to the project. If clipboard access is unavailable,
the toolbar displays the selected prompt for manual copying.

Set a unique `data-annotation-id` on a component's rendered root for a stable
target across layout changes. An optional `data-annotation-label` or
`aria-label` describes the element. Otherwise the toolbar uses its HTML ID or
a structural selector. Drawn regions include document-relative CSS pixel
bounds and up to twelve nearby element selectors for context. Comments live in
the mounted toolbar's memory and reset when it unmounts or the page reloads.
