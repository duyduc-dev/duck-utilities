import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useDocumentTheme } from "@duckutils/ui-kit/hooks/useDocumentTheme";
import {
  isPortMessage,
  reportedActive,
  requestedHeight,
  sendableText,
  THEME_MESSAGE,
  WIDGET_SANDBOX,
  widgetDocument,
  type WidgetInput,
} from "../service";
import { useT } from "@/i18n";

const START_HEIGHT = 160;

interface WidgetFrameProps {
  code: string;
  hidden: boolean;
  /** The pointer or the keyboard focus entered or left the widget. */
  onActiveChange: (active: boolean) => void;
  /** The user sent something from the widget; without it the widget cannot send. */
  onSend?: (text: string) => void;
}

export function WidgetFrame({ code, hidden, onActiveChange, onSend }: WidgetFrameProps) {
  const { t } = useT();
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(START_HEIGHT);
  const theme = useDocumentTheme();
  // the port outlives the render that received it: it reads the latest handler from here
  const sender = useRef(onSend);
  const hasPort = useRef(false);
  // A new srcdoc reloads the widget and loses its state: later theme changes are sent as messages instead.
  const [initialTheme] = useState(theme);
  const inside = useRef<Record<WidgetInput, boolean>>({ pointer: false, keyboard: false });

  const sendTheme = () =>
    frame.current?.contentWindow?.postMessage({ type: THEME_MESSAGE, theme }, "*");

  useEffect(sendTheme);

  useLayoutEffect(() => {
    sender.current = onSend;
  });

  // before the frame can load, so its first report is not missed
  useLayoutEffect(() => {
    const track = (input: WidgetInput, active: boolean) => {
      inside.current[input] = active;
      onActiveChange(inside.current.pointer || inside.current.keyboard);
    };
    // the frame can miss the pointer leaving it: the pointer seen elsewhere on the page says the same
    const leave = (event: PointerEvent) => {
      if (inside.current.pointer && event.target !== frame.current) track("pointer", false);
    };
    const receive = (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      // only the first port: the bridge posts it before any code of the widget runs
      const port = event.ports[0];
      if (port && !hasPort.current && isPortMessage(event.data)) {
        hasPort.current = true;
        port.onmessage = ({ data }) => {
          const text = sendableText(data);
          if (text && navigator.userActivation?.isActive) sender.current?.(text);
        };
      }
      const next = requestedHeight(event.data);
      if (next !== null) setHeight(next);
      const active = reportedActive(event.data);
      if (active) track(active.input, active.active);
    };
    window.addEventListener("message", receive);
    document.addEventListener("pointermove", leave);
    return () => {
      window.removeEventListener("message", receive);
      document.removeEventListener("pointermove", leave);
    };
  }, [onActiveChange]);

  return (
    <iframe
      ref={frame}
      title={t("chat:widget.title")}
      sandbox={WIDGET_SANDBOX}
      srcDoc={widgetDocument(code, initialTheme)}
      onLoad={sendTheme}
      hidden={hidden}
      className="block w-full border-0"
      // a frame whose color scheme differs from the page's is painted opaque
      style={{ height, colorScheme: theme }}
    />
  );
}
