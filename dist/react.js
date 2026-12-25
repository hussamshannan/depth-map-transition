"use client";
import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DepthTransition } from './index.js';
const Context = createContext(null);
const fill = { position: 'fixed', inset: 0, width: '100%', height: '100%', display: 'block', zIndex: -1 };
/** Put this once, above everything that changes between pages: in Next.js that is `app/layout.tsx`. */
export function DepthStage(props) {
    const { scenes, initial, settings, options, mark, children, canvasStyle, canvasClassName, contentClassName } = props;
    const canvas = useRef(null);
    const content = useRef(null);
    const latest = useRef(props);
    latest.current = props;
    const engineRef = useRef(null);
    const ticket = useRef(0);
    const [engine, setEngine] = useState(null);
    const [scene, setScene] = useState(initial);
    const [ready, setReady] = useState(false);
    const preload = useCallback(async (id) => {
        const e = engineRef.current;
        const source = latest.current.scenes[id];
        if (!source)
            throw new Error(`depth-map-transition: there is no scene called "${id}"`);
        await e?.load(id, source);
    }, []);
    useEffect(() => {
        const e = new DepthTransition(canvas.current, { ...latest.current.options, ...latest.current.settings, content: content.current });
        engineRef.current = e;
        setEngine(e);
        const mine = ++ticket.current;
        preload(latest.current.initial).then(() => {
            if (engineRef.current !== e || ticket.current !== mine)
                return;
            e.show(latest.current.initial);
            setReady(true);
        }).catch((error) => { if (engineRef.current === e)
            latest.current.onError?.(error); });
        return () => { ticket.current++; engineRef.current = null; e.destroy(); };
    }, [preload]);
    useEffect(() => { if (engine && settings)
        engine.set(settings); }, [engine, settings]);
    useEffect(() => { if (engine && mark)
        engine.setMark(mark); }, [engine, mark]);
    const go = useCallback(async (id, goOptions = {}) => {
        const mine = ++ticket.current;
        setScene(id);
        try {
            await preload(id);
        }
        catch (error) {
            latest.current.onError?.(error);
            if (ticket.current === mine)
                goOptions.onCut?.(); // the picture failed, but the visitor still gets the page
            return false;
        }
        const e = engineRef.current;
        if (!e || ticket.current !== mine)
            return false;
        setReady(true);
        return e.go(id, goOptions);
    }, [preload]);
    const api = useMemo(() => ({ go, preload, scene, ready, engine }), [go, preload, scene, ready, engine]);
    return createElement(Context.Provider, { value: api }, createElement('canvas', { ref: canvas, 'aria-hidden': true, className: canvasClassName, style: { ...(canvasClassName ? {} : fill), ...canvasStyle } }), createElement('div', { ref: content, className: contentClassName }, children));
}
/** Use the stage from any component inside it. */
export function useDepthStage() {
    const api = useContext(Context);
    if (!api)
        throw new Error('depth-map-transition: useDepthStage needs a <DepthStage> above it');
    return api;
}
