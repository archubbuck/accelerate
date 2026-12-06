"use client";

import { attachComponentBehavior, componentParts, type ComponentPart, type ComponentValueEvent } from "@acceleratorsdk/ui/components";
import { createElement, forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { ComponentPropsWithoutRef, ElementRef } from "react";

type PartTag<T extends ComponentPart> = typeof componentParts[T]["tag"];
type ValuePart = "Calendar" | "Combobox" | "Command" | "Toggle" | "ToggleGroup";
type PartProps<T extends ComponentPart> = ComponentPropsWithoutRef<PartTag<T>>
  & (T extends ValuePart ? { onValueChange?: (value: string) => void } : {})
  & (T extends "Toast" ? { onDismiss?: () => void } : {});

type PartCallbacks = { onValueChange?: (value: string) => void; onDismiss?: () => void };

function styledPart<T extends ComponentPart>(name: T) {
  type Tag = PartTag<T>;
  type Element = ElementRef<Tag>;
  const part = componentParts[name];
  const attributes = Object.fromEntries(
    Object.entries("attributes" in part ? part.attributes : {}).map(([key, value]) => {
      if (key === "tabindex") return ["tabIndex", Number(value)];
      if (key === "autocomplete") return ["autoComplete", value];
      if (key === "inputmode") return ["inputMode", value];
      return [key, value];
    }),
  );
  const behavior = "behavior" in part ? part.behavior : undefined;
  const Part = forwardRef<Element, PartProps<T>>((props, ref) => {
    const { className, onValueChange, onDismiss, ...rest } = props as ComponentPropsWithoutRef<Tag> & PartCallbacks;
    const target = useRef<Element>(null);
    useImperativeHandle(ref, () => target.current!, []);
    useEffect(() => {
      if (behavior && target.current instanceof HTMLElement) {
        return attachComponentBehavior(behavior, target.current);
      }
    }, []);
    useEffect(() => {
      const element = target.current;
      if (!(element instanceof HTMLElement)) return;
      const change = (event: Event) => {
        if (event.target === element) onValueChange?.((event as ComponentValueEvent).detail.value);
      };
      const dismiss = (event: Event) => {
        if (event.target === element) onDismiss?.();
      };
      if (onValueChange) element.addEventListener("acc-change", change);
      if (onDismiss) element.addEventListener("acc-dismiss", dismiss);
      return () => {
        element.removeEventListener("acc-change", change);
        element.removeEventListener("acc-dismiss", dismiss);
      };
    }, [onValueChange, onDismiss]);
    return createElement(part.tag, {
      ...attributes,
      ...rest,
      ref: target,
      className: className ? part.className + " " + className : part.className,
    });
  });
  Part.displayName = name;
  return Part;
}

export const Accordion = styledPart("Accordion");
export const Alert = styledPart("Alert");
export const AlertDialog = styledPart("AlertDialog");
export const AspectRatio = styledPart("AspectRatio");
export const Attachment = styledPart("Attachment");
export const Avatar = styledPart("Avatar");
export const Badge = styledPart("Badge");
export const Breadcrumb = styledPart("Breadcrumb");
export const Bubble = styledPart("Bubble");
export const ButtonGroup = styledPart("ButtonGroup");
export const Calendar = styledPart("Calendar");
export const Card = styledPart("Card");
export const Carousel = styledPart("Carousel");
export const Chart = styledPart("Chart");
export const Checkbox = styledPart("Checkbox");
export const CodeBlock = styledPart("CodeBlock");
export const Collapsible = styledPart("Collapsible");
export const Combobox = styledPart("Combobox");
export const Command = styledPart("Command");
export const ContextMenu = styledPart("ContextMenu");
export const DatePicker = styledPart("DatePicker");
export const Dialog = styledPart("Dialog");
export const Direction = styledPart("Direction");
export const Drawer = styledPart("Drawer");
export const DropdownMenu = styledPart("DropdownMenu");
export const Empty = styledPart("Empty");
export const Field = styledPart("Field");
export const HoverCard = styledPart("HoverCard");
export const Input = styledPart("Input");
export const InputGroup = styledPart("InputGroup");
export const InputOTP = styledPart("InputOTP");
export const Item = styledPart("Item");
export const Kbd = styledPart("Kbd");
export const Label = styledPart("Label");
export const Marker = styledPart("Marker");
export const Menubar = styledPart("Menubar");
export const Message = styledPart("Message");
export const MessageScroller = styledPart("MessageScroller");
export const NativeSelect = styledPart("NativeSelect");
export const NavigationMenu = styledPart("NavigationMenu");
export const Pagination = styledPart("Pagination");
export const Popover = styledPart("Popover");
export const Progress = styledPart("Progress");
export const Questionnaire = styledPart("Questionnaire");
export const RadioGroup = styledPart("RadioGroup");
export const Resizable = styledPart("Resizable");
export const ScrollArea = styledPart("ScrollArea");
export const Select = styledPart("Select");
export const Separator = styledPart("Separator");
export const Sheet = styledPart("Sheet");
export const Sidebar = styledPart("Sidebar");
export const SidebarTrigger = styledPart("SidebarTrigger");
export const Skeleton = styledPart("Skeleton");
export const Slider = styledPart("Slider");
export const Spinner = styledPart("Spinner");
export const Switch = styledPart("Switch");
export const Table = styledPart("Table");
export const Tabs = styledPart("Tabs");
export const Textarea = styledPart("Textarea");
export const Toast = styledPart("Toast");
export const Toggle = styledPart("Toggle");
export const ToggleGroup = styledPart("ToggleGroup");
export const Tooltip = styledPart("Tooltip");
export const Trace = styledPart("Trace");
export const Typography = styledPart("Typography");
export const AccordionItem = styledPart("AccordionItem");
export const AccordionTrigger = styledPart("AccordionTrigger");
export const AlertTitle = styledPart("AlertTitle");
export const AlertDescription = styledPart("AlertDescription");
export const AttachmentMedia = styledPart("AttachmentMedia");
export const AttachmentContent = styledPart("AttachmentContent");
export const AttachmentActions = styledPart("AttachmentActions");
export const AttachmentGroup = styledPart("AttachmentGroup");
export const AvatarImage = styledPart("AvatarImage");
export const AvatarFallback = styledPart("AvatarFallback");
export const BreadcrumbList = styledPart("BreadcrumbList");
export const BreadcrumbItem = styledPart("BreadcrumbItem");
export const BreadcrumbLink = styledPart("BreadcrumbLink");
export const BreadcrumbPage = styledPart("BreadcrumbPage");
export const CardHeader = styledPart("CardHeader");
export const CardTitle = styledPart("CardTitle");
export const CardDescription = styledPart("CardDescription");
export const CardContent = styledPart("CardContent");
export const CardFooter = styledPart("CardFooter");
export const CarouselTrack = styledPart("CarouselTrack");
export const CarouselItem = styledPart("CarouselItem");
export const ChartBars = styledPart("ChartBars");
export const ChartBar = styledPart("ChartBar");
export const CodeBlockContent = styledPart("CodeBlockContent");
export const CodeBlockCopy = styledPart("CodeBlockCopy");
export const ComboboxInput = styledPart("ComboboxInput");
export const ComboboxOptions = styledPart("ComboboxOptions");
export const ComboboxOption = styledPart("ComboboxOption");
export const DialogTitle = styledPart("DialogTitle");
export const DialogDescription = styledPart("DialogDescription");
export const DialogClose = styledPart("DialogClose");
export const DialogTrigger = styledPart("DialogTrigger");
export const DropdownMenuContent = styledPart("DropdownMenuContent");
export const DropdownMenuTrigger = styledPart("DropdownMenuTrigger");
export const MenuItem = styledPart("MenuItem");
export const FieldDescription = styledPart("FieldDescription");
export const FieldError = styledPart("FieldError");
export const InputGroupAddon = styledPart("InputGroupAddon");
export const MessageContent = styledPart("MessageContent");
export const MessageActions = styledPart("MessageActions");
export const PopoverContent = styledPart("PopoverContent");
export const PopoverTrigger = styledPart("PopoverTrigger");
export const QuestionnaireStep = styledPart("QuestionnaireStep");
export const ResizableHandle = styledPart("ResizableHandle");
export const TabList = styledPart("TabList");
export const Tab = styledPart("Tab");
export const TabPanel = styledPart("TabPanel");
export const ToastClose = styledPart("ToastClose");
export const TooltipContent = styledPart("TooltipContent");
export const TraceSummary = styledPart("TraceSummary");
