import { type CSSProperties, type ReactNode } from 'react';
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
/** Put this once, above everything that changes between pages: in Next.js that is `app/layout.tsx`. */
export declare function DepthStage(props: DepthStageProps): import("react").FunctionComponentElement<import("react").ProviderProps<DepthStageApi | null>>;
/** Use the stage from any component inside it. */
export declare function useDepthStage(): DepthStageApi;
