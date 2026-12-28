import { NightSkyTicker } from './widgets/NightSkyTicker';
import { ISSWidget } from './widgets/ISSWidget';
import { AuroraWidget } from './widgets/AuroraWidget';
import { SpaceWeatherWidget } from './widgets/SpaceWeatherWidget';
import { AsteroidWidget } from './widgets/AsteroidWidget';
import { WeatherWidget } from '../WeatherWidget/WeatherWidget';
import { selectModeActive, useSettingsStore } from '../../store/useSettingsStore';

interface RightColumnProps {
  /** Portrait (iPad) mode: collapse the vertical strip into a full-width horizontal band. */
  isPortrait?: boolean;
}

const WIDGETS = [NightSkyTicker, ISSWidget, AuroraWidget, AsteroidWidget, WeatherWidget];

/**
 * Fixed, independently-scrollable right column of mission-control telemetry widgets.
 * In portrait orientation this re-flows into a full-width band above the ticker
 * (DESIGN.md "Responsive Layout" addendum) -- same `fixed` elements, different
 * top/left/right/bottom values and flex direction, no positioning-strategy switch.
 */
export function RightColumn({ isPortrait = false }: RightColumnProps) {
  // The Space Weather panel includes the Kp index, so it takes the aurora widget's place.
  const showSpaceWeather = useSettingsStore(selectModeActive('spaceWeather'));

  if (isPortrait) {
    return (
      <div className="fixed left-0 right-0 bottom-[42px] z-10 h-[140px] overflow-x-auto overflow-y-hidden px-5">
        <div className="flex flex-row gap-3 h-full">
          {/* First, so that it is in view without scrolling the band. */}
          {showSpaceWeather && (
            <div className="w-[440px] shrink-0">
              <SpaceWeatherWidget isPortrait />
            </div>
          )}
          {WIDGETS.filter((Widget) => !(showSpaceWeather && Widget === AuroraWidget)).map(
            (Widget) => (
              <div
                key={Widget.name}
                className={`shrink-0 ${Widget === ISSWidget ? 'min-w-[220px]' : 'w-[220px]'}`}
              >
                <Widget />
              </div>
            )
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="ob-side-column w-[240px] overflow-y-auto">
      <div className="flex flex-col gap-3">
        <NightSkyTicker />
        <ISSWidget />
        {showSpaceWeather ? <SpaceWeatherWidget /> : <AuroraWidget />}
        <AsteroidWidget />
        <WeatherWidget />
      </div>
    </div>
  );
}
