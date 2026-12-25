"use client";
import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { DepthTransition, type GoOptions, type Mark, type Options, type Scene, type Settings } from './index.js';

export interface DepthStageProps {
  /** Every scene, by name. Keep this object outside the component, or memoise it. */
  scenes: Record<string, Scene>;
  /** The scene to show first. */
  initial: string;
  settings?: Partial<Settings>;
  options?: Pick<Options, 'maxPixelRatio' | 'respectReducedMotion'>;
  mark?: Mark;
  /** Page content. It sits above the picture and blurs and zooms with it. */
  children?: ReactNode;
  canvasStyle?: CSSProperties;
  canvasClassName?: string;
  contentClassName?: string;
  onError?: (error: Error) => void;
}

export interface DepthStageApi {
  /** Transition to a scene. It waits for the scene to load. Resolves false if another call took over. */
  go(id: string, options?: GoOptions): Promise<boolean>;
  /** Load a scene early, for example on hover. */
  preload(id: string): Promise<void>;
  /** The scene the stage is on or going to. */
  scene: string;
  /** True once the first scene is on screen. */
  ready: boolean;
  /** The engine itself, for seek, set and setMark. Null until the stage has mounted. */
  engine: DepthTransition | null;
}

const Context = createContext<DepthStageApi | null>(null);

const fill: CSSProperties = { position: 'fixed', inset: 0, width: '100%', height: '100%', display: 'block', zIndex: -1 };

/** Put this once, above everything that changes between pages: in Next.js that is `app/layout.tsx`. */
export function DepthStage(props: DepthStageProps) {
  const { scenes, initial, settings, options, mark, children, canvasStyle, canvasClassName, contentClassName } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const engineRef = useRef<DepthTransition | null>(null);
  const ticket = useRef(0);
  const [engine, setEngine] = useState<DepthTransition | null>(null);
  const [scene, setScene] = useState(initial);
  const [ready, setReady] = useState(false);

  const preload = useCallback(async (id: string) => {
    const e = engineRef.current;
    const source = latest.current.scenes[id];
    if (!source) throw new Error(`depth-map-transition: there is no scene called "${id}"`);
    await e?.load(id, source);
  }, []);

  useEffect(() => {
    const e = new DepthTransition(canvas.current!, { ...latest.current.options, ...latest.current.settings, content: content.current });
    engineRef.current = e;
    setEngine(e);
    const mine = ++ticket.current;
    preload(latest.current.initial).then(() => {
      if (engineRef.current !== e || ticket.current !== mine) return;
      e.show(latest.current.initial);
      setReady(true);
    }).catch((error: Error) => { if (engineRef.current === e) latest.current.onError?.(error); });
    return () => { ticket.current++; engineRef.current = null; e.destroy(); };
  }, [preload]);

  useEffect(() => { if (engine && settings) engine.set(settings); }, [engine, settings]);
  useEffect(() => { if (engine && mark) engine.setMark(mark); }, [engine, mark]);

  const go = useCallback(async (id: string, goOptions: GoOptions = {}) => {
    const mine = ++ticket.current;
    setScene(id);
    try {
      await preload(id);
    } catch (error) {
      latest.current.onError?.(error as Error);
      if (ticket.current === mine) goOptions.onCut?.(); // the picture failed, but the visitor still gets the page
      return false;
    }
    const e = engineRef.current;
    if (!e || ticket.current !== mine) return false;
    setReady(true);
    return e.go(id, goOptions);
  }, [preload]);

  const api = useMemo<DepthStageApi>(() => ({ go, preload, scene, ready, engine }), [go, preload, scene, ready, engine]);

  return createElement(Context.Provider, { value: api },
    createElement('canvas', { ref: canvas, 'aria-hidden': true, className: canvasClassName, style: { ...(canvasClassName ? {} : fill), ...canvasStyle } }),
    createElement('div', { ref: content, className: contentClassName }, children));
}

/** Use the stage from any component inside it. */
export function useDepthStage(): DepthStageApi {
  const api = useContext(Context);
  if (!api) throw new Error('depth-map-transition: useDepthStage needs a <DepthStage> above it');
  return api;
}
