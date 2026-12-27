import { useRef } from 'react';
import { useAlertStore } from '../../alert/useAlertStore';
import { useAutoRotation } from '../../hooks/useAutoRotation';
import { useGeolocation } from '../../hooks/useGeolocation';
import { useOrientation } from '../../hooks/useOrientation';
import { AlertOverlay } from '../AlertOverlay/AlertOverlay';
import { Globe } from '../Globe/Globe';
import { useEngageGlitch } from '../Globe/useEngageGlitch';
import { HudStatusPanel } from '../HudStatusPanel/HudStatusPanel';
import { HudCollectorPanel } from '../HudCollectorPanel/HudCollectorPanel';
import { HudEventPanel } from '../HudEventPanel/HudEventPanel';
import { LeftColumn, RightColumn } from '../SideColumns';
import { BaselineWidget } from '../SideColumns/widgets/BaselineWidget';
import { SettingsModal, SettingsTrigger } from '../SettingsModal';
import { SkyMapModal } from '../SkyMapModal/SkyMapModal';
import { SourceDirectoryModal } from '../SourceDirectoryModal/SourceDirectoryModal';
import { Ticker } from '../Ticker/Ticker';
import { ModeDeck } from '../ModeDeck/ModeDeck';
import { PrimaryDegradedBanner } from '../PrimaryDegradedBanner/PrimaryDegradedBanner';

/**
 * Globe-dominant layout.
 * The Three.js Globe canvas fills 100vw x 100vh.
 * All UI elements are fixed-position HUD overlays on top of the canvas.
 */
export function Dashboard() {
  // Request geolocation once on mount; result stored in Zustand
  useGeolocation();
  useAutoRotation();
  const isPortrait = useOrientation();
  const globeRef = useRef<HTMLDivElement>(null);
  useEngageGlitch(globeRef);
  const alerting = useAlertStore((state) => state.phase.name === 'alert');

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-ob-bg-primary"
      data-alert={alerting || undefined}
    >
      {/* Globe canvas -- fills entire viewport, z-0 */}
      <div ref={globeRef} className="fixed inset-0 z-0">
        <Globe />
      </div>

      {/* Ambient effects -- above globe, below HUD panels */}

      {/* Ambient overlays: dot grid (z-1) and scanline sweep (z-2) sit above globe (z-0) */}
      <div className="fixed inset-0 z-[1] pointer-events-none ob-dot-grid ob-dot-grid-animated" />
      <div className="fixed inset-0 z-[2] pointer-events-none ob-scanline" />

      {/* HUD overlays -- z-20 and above */}

      {/* Status and clock on the left, collector badges and sky map toggle on the right. In
          portrait the widget band follows them in one flow, in landscape each side column does, so
          no panel can cover the widgets however tall it grows. */}
      {isPortrait ? (
        <div className="ob-portrait-header fixed top-5 left-0 right-0 z-20">
          <div className="ob-portrait-header-row">
            <HudStatusPanel />
            <HudCollectorPanel isPortrait />
          </div>
          <LeftColumn isPortrait />
        </div>
      ) : (
        <>
          <div className="ob-side-stack fixed top-5 left-5 z-20">
            <HudStatusPanel />
            <LeftColumn />
          </div>
          <div className="ob-side-stack fixed top-5 right-5 z-20">
            <HudCollectorPanel />
            <RightColumn />
          </div>
        </>
      )}

      {/* Settings trigger icon + slide-in modal (Modals z-50+ layer) */}
      <SettingsTrigger />
      <SettingsModal />

      {/* Portrait: the right column's widgets are a full-width band above the ticker
          (DESIGN.md addendum) */}
      {isPortrait && <RightColumn isPortrait />}
      {isPortrait && <BaselineWidget isPortrait />}

      {/* Bottom center: display modes, scenes and Showtime, above the ticker */}
      <ModeDeck isPortrait={isPortrait} />

      {/* Right center: event detail slide-in. After the deck, so a tall panel stays readable. */}
      <HudEventPanel />

      {/* Bottom: scrolling event ticker */}
      <div className="fixed bottom-0 left-0 right-0 z-20" data-callout-avoid>
        <Ticker />
      </div>

      {/* Critical event alert -- z-30, above the panels it dims, below banners and modals */}
      <AlertOverlay />

      {/* Sky Map modal (fullscreen overlay) */}
      <SkyMapModal />

      {/* Source Directory modal (fullscreen overlay) */}
      <SourceDirectoryModal />

      {/* Primary source degradation warning -- z-40, below ConnectionBanner (z-50) */}
      <PrimaryDegradedBanner />
    </div>
  );
}
