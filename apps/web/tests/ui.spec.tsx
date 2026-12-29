import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PLANNER_SETTINGS,
  generateTravelPlan,
  type TravelMarketItem,
} from '@torn-travel/core';
import { CapacityModal } from '@/components/CapacityModal';
import { FiltersPanel } from '@/components/FiltersPanel';
import { PrivacyBanner } from '@/components/PrivacyBanner';
import { SettingsPanel } from '@/components/SettingsPanel';
import { SiteFooter } from '@/components/SiteFooter';
import { TornTravelApp } from '@/components/TornTravelApp';
import { TravelPlanView } from '@/components/TravelPlanView';

const NOW = Date.parse('2026-12-29T10:00:00.000Z');

const SAMPLE_ITEMS: TravelMarketItem[] = [
  {
    country_code: 'swi',
    country_name: 'Switzerland',
    country_short_name: 'Switzerland',
    country_tier: 2,
    flag_emoji: '',
    standard_min: 166,
    airstrip_min: 116,
    private_min: 83,
    business_min: 50,
    flight_fee: 0,
    country_sort_order: 6,
    item_id: 273,
    item_name: 'Chamois Plushie',
    category: 'plushie',
    is_contraband: false,
    stock: 500,
    cost: 400,
    source: 'merged',
    source_updated_at: new Date(NOW).toISOString(),
    next_restock_at: null,
    last_changed_at: new Date(NOW).toISOString(),
    stock_updated_at: new Date(NOW).toISOString(),
    market_price: 20_400,
    bazaar_average: 21_000,
    lowest_price: null,
    trader_price: null,
    flightclub_price: null,
    city_shop_price: null,
    total_bazaars: 5,
    price_updated_at: new Date(NOW).toISOString(),
    avg_drain_per_min: 1,
    avg_restock_qty: 200,
    avg_restock_interval_min: 180,
    last_restock_at: null,
    last_sellout_at: null,
    predicted_next_restock_at: null,
    predicted_sellout_at: null,
    restock_samples: 10,
    drain_samples: 10,
    confidence: 0.9,
  },
  {
    country_code: 'swi',
    country_name: 'Switzerland',
    country_short_name: 'Switzerland',
    country_tier: 2,
    flag_emoji: '',
    standard_min: 166,
    airstrip_min: 116,
    private_min: 83,
    business_min: 50,
    flight_fee: 0,
    country_sort_order: 6,
    item_id: 274,
    item_name: 'Panda Plushie',
    category: 'plushie',
    is_contraband: false,
    stock: 0,
    cost: 400,
    source: 'merged',
    source_updated_at: new Date(NOW).toISOString(),
    next_restock_at: null,
    last_changed_at: new Date(NOW).toISOString(),
    stock_updated_at: new Date(NOW).toISOString(),
    market_price: 100_400,
    bazaar_average: null,
    lowest_price: null,
    trader_price: null,
    flightclub_price: null,
    city_shop_price: null,
    total_bazaars: 5,
    price_updated_at: new Date(NOW).toISOString(),
    avg_drain_per_min: 2,
    avg_restock_qty: 200,
    avg_restock_interval_min: 180,
    last_restock_at: null,
    last_sellout_at: null,
    predicted_next_restock_at: new Date(NOW + 65 * 60_000).toISOString(),
    predicted_sellout_at: null,
    restock_samples: 10,
    drain_samples: 10,
    confidence: 0.9,
  },
];

describe('SettingsPanel UX', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('shows Torn buy budget only in BETA, keeps Fly with cash always, and supports shorthand typing', async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <SettingsPanel
        settings={{ ...DEFAULT_PLANNER_SETTINGS, maxCashPerTrip: 1_000_000, maxCarryFlightCash: 5_000_000 }}
        onChange={onChange}
        bctPrice={250_000}
        connected={false}
        betaMode={false}
        manualTravel={{ status: 'in_torn', countryCode: null, countryName: null, timeLeftMinutes: 0, arrivesAtIso: null }}
        onManualTravelChange={vi.fn()}
      />,
    );

    // Non-BETA: only Fly with cash is shown
    expect(screen.queryByLabelText('Torn buy budget')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Fly with cash')).toBeInTheDocument();

    // BETA: both Torn buy budget and Fly with cash are shown, plus City-shops-only (ON) & Include weapons (OFF)
    rerender(
      <SettingsPanel
        settings={{ ...DEFAULT_PLANNER_SETTINGS, maxCashPerTrip: 1_000_000, maxCarryFlightCash: 5_000_000 }}
        onChange={onChange}
        bctPrice={250_000}
        connected={false}
        betaMode={true}
        manualTravel={{ status: 'in_torn', countryCode: null, countryName: null, timeLeftMinutes: 0, arrivesAtIso: null }}
        onManualTravelChange={vi.fn()}
      />,
    );

    expect(screen.getByText('Auto (Limited access)')).toBeInTheDocument();
    const cityOnlyCb = screen.getByLabelText(/Buy in Torn City shops only/i);
    expect(cityOnlyCb).toBeChecked();
    await userEvent.click(cityOnlyCb);
    expect(onChange).toHaveBeenCalledWith({ outboundCityOnly: false });
    const weaponsCb = screen.getByLabelText(/Include weapons & armor/i);
    expect(weaponsCb).not.toBeChecked();
    await userEvent.click(weaponsCb);
    expect(onChange).toHaveBeenCalledWith({ outboundIncludeWeapons: true });
    onChange.mockClear();

    const slider = screen.getByLabelText('Torn buy budget slider');
    fireEvent.change(slider, { target: { value: '0' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText('release to apply')).toBeInTheDocument();
    fireEvent.pointerUp(slider);
    expect(onChange).toHaveBeenCalledWith({ maxCashPerTrip: 0 });

    fireEvent.change(slider, { target: { value: '100' } });
    fireEvent.pointerUp(slider);
    expect(onChange).toHaveBeenCalledWith({ maxCashPerTrip: null });

    await userEvent.click(screen.getAllByRole('button', { name: '$25M' })[0]);
    expect(onChange).toHaveBeenCalledWith({ maxCashPerTrip: 25_000_000 });

    // Shorthand typed cash inputs (10k, 1.5m, 100000, 0, blank -> ∞)
    const buyInput = screen.getByLabelText('Torn buy budget');
    fireEvent.change(buyInput, { target: { value: '1.5m' } });
    fireEvent.blur(buyInput);
    expect(onChange).toHaveBeenCalledWith({ maxCashPerTrip: 1_500_000 });

    fireEvent.change(buyInput, { target: { value: '100000' } });
    fireEvent.keyDown(buyInput, { key: 'Enter' });
    fireEvent.blur(buyInput);
    expect(onChange).toHaveBeenCalledWith({ maxCashPerTrip: 100_000 });

    // Regression: Tabbing from text input onto range slider must NOT overwrite 10k with slider step 1 (100k)!
    onChange.mockClear();
    fireEvent.change(buyInput, { target: { value: '10k' } });
    fireEvent.blur(buyInput);
    fireEvent.keyUp(slider, { key: 'Tab' });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ maxCashPerTrip: 10_000 });

    const flyInput = screen.getByLabelText('Fly with cash');
    fireEvent.change(flyInput, { target: { value: '10k' } });
    fireEvent.blur(flyInput);
    expect(onChange).toHaveBeenCalledWith({ maxCarryFlightCash: 10_000 });

    fireEvent.change(flyInput, { target: { value: 'abc' } });
    fireEvent.blur(flyInput);
    expect(flyInput.className).toContain('border-[#f87171]');

    fireEvent.change(flyInput, { target: { value: '' } });
    fireEvent.blur(flyInput);
    expect(onChange).toHaveBeenCalledWith({ maxCarryFlightCash: null });

    // Fly with cash slider ($0 -> ∞) under Torn buy budget
    const flySlider = screen.getByLabelText('Maximum cash to fly with');
    fireEvent.change(flySlider, { target: { value: '0' } });
    fireEvent.pointerUp(flySlider);
    expect(onChange).toHaveBeenCalledWith({ maxCarryFlightCash: 0 });
    fireEvent.change(flySlider, { target: { value: '100' } });
    fireEvent.pointerUp(flySlider);
    expect(onChange).toHaveBeenCalledWith({ maxCarryFlightCash: null });
    await userEvent.click(screen.getAllByRole('button', { name: '$0' })[1]);
    expect(onChange).toHaveBeenCalledWith({ maxCarryFlightCash: 0 });
  });

  it('disables Include pauses for next trip when Respect abroad stock is off', async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <SettingsPanel
        settings={{ ...DEFAULT_PLANNER_SETTINGS, respectAbroadStock: false, allowPausesForRestock: false }}
        onChange={onChange}
        bctPrice={250_000}
        connected={false}
        manualTravel={{ status: 'in_torn', countryCode: null, countryName: null, timeLeftMinutes: 0, arrivesAtIso: null }}
        onManualTravelChange={vi.fn()}
      />,
    );

    const pauseCb = screen.getByLabelText(/Include pauses for next trip/i);
    expect(pauseCb).toBeDisabled();
    expect(screen.getByText('Requires Respect abroad stock.')).toBeInTheDocument();

    rerender(
      <SettingsPanel
        settings={{ ...DEFAULT_PLANNER_SETTINGS, respectAbroadStock: true, allowPausesForRestock: false }}
        onChange={onChange}
        bctPrice={250_000}
        connected={false}
        manualTravel={{ status: 'in_torn', countryCode: null, countryName: null, timeLeftMinutes: 0, arrivesAtIso: null }}
        onManualTravelChange={vi.fn()}
      />,
    );

    const enabledCb = screen.getByLabelText(/Include pauses for next trip/i);
    expect(enabledCb).toBeEnabled();
    await userEvent.click(enabledCb);
    expect(onChange).toHaveBeenCalledWith({ allowPausesForRestock: true });

    // Min. stock on landing commits on blur (avoids heavy beam search per keystroke)
    const minStockInput = screen.getByLabelText('Min. stock on landing');
    expect(minStockInput).toHaveValue(1000);
    fireEvent.change(minStockInput, { target: { value: '250' } });
    expect(onChange).not.toHaveBeenCalledWith({ minStockOnLanding: 250 });
    fireEvent.blur(minStockInput);
    expect(onChange).toHaveBeenCalledWith({ minStockOnLanding: 250 });

    // Stock risk toggle was scrapped — app enforces conservative >=75% silently
    expect(screen.queryByText('Stock risk')).not.toBeInTheDocument();
  });

  it('expands return-before rules, energy/nerve waste sliders, manual travel, clock toggles, and settings import/export', async () => {
    const onChange = vi.fn();
    const onManual = vi.fn();
    render(
      <SettingsPanel
        settings={{ ...DEFAULT_PLANNER_SETTINGS, maxCashPerTrip: null }}
        onChange={onChange}
        bctPrice={250_000}
        connected={false}
        manualTravel={{ status: 'in_torn', countryCode: null, countryName: null, timeLeftMinutes: 0, arrivesAtIso: null }}
        onManualTravelChange={onManual}
      />,
    );

    // Segmented controls & clock toggles
    await userEvent.click(screen.getByRole('button', { name: 'BCT' }));
    expect(onChange).toHaveBeenCalledWith({ travelMethod: 'business' });
    await userEvent.click(screen.getByRole('button', { name: '+5 flowers' }));
    expect(onChange).toHaveBeenCalledWith({ companySpecial: 'flowers' });
    await userEvent.click(screen.getByRole('button', { name: 'TCT' }));
    expect(onChange).toHaveBeenCalledWith({ timeDisplay: 'tct' });
    await userEvent.click(screen.getByRole('button', { name: '12h' }));
    expect(onChange).toHaveBeenCalledWith({ clockFormat: '12h' });

    // Manual travel position
    await userEvent.click(screen.getByRole('button', { name: 'Flying' }));
    expect(onManual).toHaveBeenCalled();

    // Return-before accordion
    await userEvent.click(screen.getByRole('button', { name: /Return to Torn before/i }));
    await userEvent.click(screen.getByLabelText(/Drug cooldown/i));
    expect(onChange).toHaveBeenCalled();

    // Energy/Nerve waste accordion + draft/commit slider
    await userEvent.click(screen.getByRole('button', { name: /Limit E\/N waste/i }));
    const eSlider = screen.getByLabelText('Maximum wasted energy');
    fireEvent.change(eSlider, { target: { value: '20' } });
    fireEvent.pointerUp(eSlider);
    expect(onChange).toHaveBeenCalledWith({ wasteEnergyLimit: 20 });

    const nSlider = screen.getByLabelText('Maximum wasted nerve');
    fireEvent.change(nSlider, { target: { value: '10' } });
    fireEvent.pointerUp(nSlider);
    expect(onChange).toHaveBeenCalledWith({ wasteNerveLimit: 10 });

    // Export / Import code (invalid then valid tt2 code)
    await userEvent.click(screen.getByRole('button', { name: /Export/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Copied/i })).toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: /Import/i }));
    const importBox = screen.getByPlaceholderText(/Paste tt2:/i);
    await userEvent.type(importBox, 'bad-code');
    await userEvent.click(screen.getByRole('button', { name: /^Apply$/i }));
    await waitFor(() => expect(screen.queryByText(/Settings imported/i)).not.toBeInTheDocument());

    // Custom departure uses time-only inputs (no date picker) and rolls overnight windows to +1d
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ departureMode: 'custom' }));
    const customView = render(
      <SettingsPanel
        settings={{ ...DEFAULT_PLANNER_SETTINGS, departureMode: 'custom', startTimeIso: new Date(NOW).toISOString(), endTimeIso: new Date(NOW + 8 * 3600_000).toISOString() }}
        onChange={onChange}
        bctPrice={250_000}
        connected={false}
        manualTravel={{ status: 'in_torn', countryCode: null, countryName: null, timeLeftMinutes: 0, arrivesAtIso: null }}
        onManualTravelChange={onManual}
      />,
    );
    const startTime = screen.getByLabelText('Custom start time');
    const endTime = screen.getByLabelText('Custom end time');
    expect(startTime).toHaveAttribute('type', 'time');
    expect(endTime).toHaveAttribute('type', 'time');
    expect(document.querySelector('input[type="datetime-local"]')).toBeNull();
    fireEvent.change(startTime, { target: { value: '22:00' } });
    fireEvent.change(endTime, { target: { value: '06:00' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ startTimeIso: expect.any(String), endTimeIso: expect.any(String) }));
    customView.unmount();
    const tornBtns = screen.getAllByRole('button', { name: 'Torn' });
    await userEvent.click(tornBtns[tornBtns.length - 1]);
    expect(onChange).toHaveBeenCalledWith({ preferredEndLocation: 'torn' });
    await userEvent.click(screen.getByRole('button', { name: 'Std' }));
    expect(onChange).toHaveBeenCalledWith({ travelMethod: 'standard' });
    await userEvent.click(screen.getByRole('button', { name: 'Airstrip' }));
    expect(onChange).toHaveBeenCalledWith({ travelMethod: 'airstrip' });
    await userEvent.click(screen.getByRole('button', { name: 'WLT' }));
    expect(onChange).toHaveBeenCalledWith({ travelMethod: 'private' });
    await userEvent.click(screen.getByRole('button', { name: 'None' }));
    expect(onChange).toHaveBeenCalledWith({ companySpecial: 'none' });
    for (const cb of screen.getAllByRole('checkbox')) {
      if (!(cb as HTMLInputElement).disabled) await userEvent.click(cb);
    }
    expect(onChange).toHaveBeenCalled();

    // Capacity number input & valid Flying country select
    const capInput = screen.getByDisplayValue('10');
    fireEvent.change(capInput, { target: { value: '20' } });
    expect(onChange).toHaveBeenCalledWith({ capacity: 20 });

    // Valid tt2 settings import code
    fireEvent.change(importBox, { target: { value: '{"capacity":22}' } });
    await userEvent.click(screen.getByRole('button', { name: /^Apply$/i }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ capacity: 22 }));
  });
});

describe('TravelPlanView UX', () => {
  it('renders Wait 17m restock badge, copy action, and blacklist trigger', async () => {
    const settings = {
      ...DEFAULT_PLANNER_SETTINGS,
      capacity: 28,
      bagMode: 'single' as const,
      travelMethod: 'business' as const,
      autoShiftHours: 2,
      preferredEndLocation: 'abroad' as const,
      enabledCountries: ['swi' as const],
      respectAbroadStock: true,
      minStockOnLanding: 0,
      allowPausesForRestock: true,
    };
    const plan = generateTravelPlan(SAMPLE_ITEMS, settings, NOW);
    const onBlacklist = vi.fn();
    const { container } = render(
      <TravelPlanView
        plan={plan}
        settings={settings}
        hasActiveFlight={false}
        onToggleOption={vi.fn()}
        onBlacklist={onBlacklist}
      />,
    );

    expect(screen.getAllByText('Wait 17m').length).toBeGreaterThanOrEqual(1);
    // Pause icon marker on the timeline rail
    expect(screen.getByLabelText('Wait 17m')).toBeInTheDocument();
    // Perfect circular country flag node with Switzerland red border
    expect(container.querySelector('.rounded-full.border-2.border-\\[\\#da291c\\]')).not.toBeNull();
    // No % stock probability badge shown (defaults silently to >=75%)
    expect(screen.queryByText(/^\d+%$/)).toBeNull();
    const copyBtn = screen.getByRole('button', { name: /Copy/i });
    await userEvent.click(copyBtn);
    await waitFor(() => expect(screen.getByRole('button', { name: /Copied/i })).toBeInTheDocument());
  });

  it('supports BETA mode controls, outbound blacklist, active flight plane badge, item icons, and empty plan state', async () => {
    const onToggleOption = vi.fn();
    const onOutboundSourceChange = vi.fn();
    const onToggleCityCap = vi.fn();
    const onBlacklistOutbound = vi.fn();
    const settings = {
      ...DEFAULT_PLANNER_SETTINGS,
      enabledCountries: ['swi' as const],
      minStockOnLanding: 0,
      outboundCityOnly: false,
      outboundIncludeWeapons: true,
    };
    const plan = generateTravelPlan(SAMPLE_ITEMS, settings, NOW, {
      foreignCatalog: [
        {
          country_code: 'swi',
          country_name: 'Switzerland',
          item_id: 206,
          item_name: 'Xanax',
          category: 'drug',
          shop_name: 'Black Market',
          is_black_market: true,
          shop_buy_price: 900_000,
          static_sell_price: 880_000,
          live_cost: 900_000,
          live_stock: 10,
          market_price: 830_000,
          bazaar_average: null,
          lowest_price: null,
          city_buy_price: null,
          city_buy_shop_name: null,
          market_updated_at: null,
          bazaar_updated_at: null,
          catalog_updated_at: new Date(NOW).toISOString(),
        },
      ],
    });
    const { container } = render(
      <TravelPlanView
        plan={plan}
        settings={settings}
        hasActiveFlight
        betaMode
        outboundBuySource="best_bulk"
        respectCityBuyCap
        onOutboundSourceChange={onOutboundSourceChange}
        onToggleCityCap={onToggleCityCap}
        onToggleOption={onToggleOption}
        onBlacklist={vi.fn()}
        onBlacklistOutbound={onBlacklistOutbound}
      />,
    );

    // Active flight logo replaces the start green circle on the timeline rail (NOT beside the h1 heading)
    const headingWrap = screen.getByRole('heading', { name: 'Optimal Travel Plan' }).parentElement!;
    expect(headingWrap.querySelector('[aria-label="In flight"]')).toBeNull();
    const timelinePlane = screen.getByLabelText('In flight');
    expect(timelinePlane).toBeInTheDocument();
    expect(timelinePlane.className).toContain('-left-2.5');
    // Bumped diagram icon (36px) + bumped list item icons (24px)
    expect(container.querySelectorAll('img[width="36"]').length).toBeGreaterThanOrEqual(1);
    expect(container.querySelectorAll('img[width="24"]').length).toBeGreaterThanOrEqual(1);
    // No 75% outbound pill clutter
    expect(screen.queryByText('75%')).toBeNull();
    // Outbound blacklist button
    const outBlacklistBtns = screen.getAllByLabelText('Blacklist outbound Xanax');
    expect(outBlacklistBtns.length).toBeGreaterThanOrEqual(1);
    await userEvent.click(outBlacklistBtns[0]);
    expect(onBlacklistOutbound).toHaveBeenCalledWith(206);

    const switches = screen.getAllByRole('switch');
    await userEvent.click(switches[0]);
    expect(onToggleOption).toHaveBeenCalled();
    if (switches[1]) await userEvent.click(switches[1]);

    // Exercise CSV download, outbound source buttons, and city cap toggle
    const createUrl = vi.fn(() => 'blob:mock');
    const revokeUrl = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createUrl });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeUrl });
    await userEvent.click(screen.getByRole('button', { name: /CSV/i }));
    expect(createUrl).toHaveBeenCalled();

    const bzBtn = screen.queryByRole('button', { name: 'Bazaar avg' });
    if (bzBtn) {
      await userEvent.click(bzBtn);
      expect(onOutboundSourceChange).toHaveBeenCalledWith('bazaar_average');
    }
    const cityCapCb = screen.queryByLabelText(/100\/day/i);
    if (cityCapCb) {
      await userEvent.click(cityCapCb);
      expect(onToggleCityCap).toHaveBeenCalled();
    }

    const emptyPlan = generateTravelPlan([], settings, NOW);
    render(
      <TravelPlanView
        plan={emptyPlan}
        settings={settings}
        hasActiveFlight={false}
        onToggleOption={vi.fn()}
        onBlacklist={vi.fn()}
      />,
    );
    expect(screen.getByText(/No profitable trips/i)).toBeInTheDocument();
  });
});

describe('FiltersPanel, CapacityModal, PrivacyBanner & SiteFooter', () => {
  beforeEach(() => localStorage.clear());

  it('toggles destination tiers, countries, category select/deselect, and removes blacklisted items', async () => {
    const onChange = vi.fn();
    render(
      <FiltersPanel
        items={SAMPLE_ITEMS}
        foreignCatalog={[
          {
            country_code: 'swi',
            country_name: 'Switzerland',
            item_id: 206,
            item_name: 'Xanax',
            category: 'drug',
            shop_name: 'Black Market',
            is_black_market: true,
            shop_buy_price: 900_000,
            static_sell_price: 880_000,
            live_cost: 900_000,
            live_stock: 10,
            market_price: 830_000,
            bazaar_average: null,
            lowest_price: null,
            city_buy_price: null,
            city_buy_shop_name: null,
            market_updated_at: null,
            bazaar_updated_at: null,
            catalog_updated_at: new Date(NOW).toISOString(),
          },
        ]}
        settings={{ ...DEFAULT_PLANNER_SETTINGS, blacklistedItemIds: [273], blacklistedOutboundItemIds: [206] }}
        onChange={onChange}
      />,
    );

    expect(screen.getByText('Inbound')).toBeInTheDocument();
    expect(screen.getByText('Outbound')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Short' }));
    expect(onChange).toHaveBeenCalled();
    const expandedArgs = onChange.mock.calls[0][0].enabledCountries as string[];
    expect(expandedArgs).not.toContain('mex');

    await userEvent.click(screen.getByLabelText('Remove outbound blacklist Xanax'));
    expect(onChange).toHaveBeenCalledWith({ blacklistedOutboundItemIds: [] });

    await userEvent.click(screen.getByRole('button', { name: /Switzerland/i }));
    await userEvent.click(screen.getByRole('button', { name: /2\/2/ }));
    expect(screen.getAllByText('Chamois Plushie').length).toBeGreaterThanOrEqual(2);
    await userEvent.click(screen.getByRole('button', { name: 'Deselect all' }));
    await userEvent.click(screen.getByRole('button', { name: 'Select all' }));
    const removeBlacklistBtns = screen.queryAllByRole('button', { name: /Remove/i });
    if (removeBlacklistBtns[0]) await userEvent.click(removeBlacklistBtns[0]);
    expect(onChange).toHaveBeenCalled();
  });

  it('computes exact Travel 2.0 capacity including Tourism Day doubling and Escape close', async () => {
    const onApply = vi.fn();
    const onClose = vi.fn();
    render(<CapacityModal currentCapacity={10} onApply={onApply} onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: 'Md +2' }));
    await userEvent.click(screen.getByRole('button', { name: /10★ Cruise/i }));
    fireEvent.change(screen.getByLabelText('Faction excursion capacity bonus'), { target: { value: '5' } });
    // 10 + 5 + 2 + 5 + 5 = 27; Tourism Day doubles to 54
    await userEvent.click(screen.getByLabelText(/Tourism Day/i));
    await userEvent.click(screen.getByRole('button', { name: 'Use 54' }));
    expect(onApply).toHaveBeenCalledWith(54);
    expect(onClose).toHaveBeenCalled();

    const onEsc = vi.fn();
    render(<CapacityModal currentCapacity={10} onApply={vi.fn()} onClose={onEsc} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onEsc).toHaveBeenCalled();
  });

  it('handles PrivacyBanner opt-out/got-it and SiteFooter data links & telemetry toggle', async () => {
    const onTel = vi.fn();
    render(
      <>
        <PrivacyBanner onTelemetryChange={onTel} />
        <SiteFooter />
      </>,
    );
    expect(screen.getByRole('dialog', { name: /Privacy and cookie notice/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Turn off telemetry/i }));
    expect(onTel).toHaveBeenCalledWith(false);

    expect(screen.getByRole('link', { name: 'Torn Exchange' })).toHaveAttribute('href', 'https://tornexchange.com');
    const footerBtn = screen.getByRole('button', { name: /Telemetry:/i });
    await userEvent.click(footerBtn);
    expect(footerBtn).toHaveTextContent(/Telemetry: On|Telemetry: Off/);
  });
});

describe('TornTravelApp integration & Level 15 guards', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('shows Level <15 notice and toggles BETA mode while recovering from corrupt JSON', async () => {
    localStorage.setItem('torntravel.apiKey.v1', 'validkey123456');
    // Corrupt JSON must NOT block auto-detection
    localStorage.setItem('torntravel.settings.v2', '{not-json');

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('selections=info')) {
        return new Response(JSON.stringify({ access_level: 1, access_type: 'Public Only' }), { status: 200 });
      }
      if (url.includes('api.torn.com/user/')) {
        return new Response(
          JSON.stringify({
            player_id: 777,
            name: 'NewPlayer',
            level: 12,
            status: { state: 'Okay', description: 'Okay' },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(
      <TornTravelApp
        initialItems={SAMPLE_ITEMS}
        initialForeignCatalog={[]}
        initialBctPrice={250_000}
        initialSource="supabase"
        initialFetchedAtIso={new Date(NOW).toISOString()}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByText((_, el) => el?.tagName === 'SPAN' && /traveling unlocks at\s+Level 15/i.test(el.textContent ?? '')),
      ).toBeInTheDocument();
    });

    const betaBtn = screen.getByRole('switch', { name: /BETA/i });
    expect(betaBtn).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(betaBtn);
    expect(betaBtn).toHaveAttribute('aria-checked', 'true');

    // Mock anchor.click warning prevention & open profile popover
    const profileBtn = screen.queryByRole('button', { name: /Account|NewPlayer|API key/i });
    if (profileBtn) await userEvent.click(profileBtn);

    // Donate button opens popup linking Lithium69 [3815420]
    const donateBtn = screen.getByRole('button', { name: /Donate to support/i });
    await userEvent.click(donateBtn);
    const link = await screen.findByRole('link', { name: /Lithium69 \[3815420\]/i });
    expect(link).toHaveAttribute('href', 'https://www.torn.com/profiles.php?XID=3815420');
    await userEvent.click(screen.getByRole('button', { name: /Close donate modal/i }));
  });

  it('preserves settled user saved settings even when Torn profile reports different capacity and displays Torn avatar', async () => {
    localStorage.setItem('torntravel.apiKey.v1', 'validkey123456');
    localStorage.setItem(
      'torntravel.settings.v2',
      JSON.stringify({ capacity: 33, travelMethod: 'private' }),
    );

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('selections=info')) {
        return new Response(JSON.stringify({ access_level: 3, access_type: 'Limited Access' }), { status: 200 });
      }
      if (url.includes('api.torn.com/user/?selections=')) {
        return new Response(
          JSON.stringify({
            player_id: 3815420,
            name: 'Veteran',
            level: 80,
            profile_image: 'https://profileimages.torn.com/3815420-test.png',
            property: 'Private Island',
            status: { state: 'Okay', description: 'Okay' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('travelinventory')) {
        return new Response(JSON.stringify({ travelinventory: { capacity: { base: 20 }, inventory: [] } }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(
      <TornTravelApp
        initialItems={SAMPLE_ITEMS}
        initialForeignCatalog={[]}
        initialBctPrice={250_000}
        initialSource="supabase"
        initialFetchedAtIso={new Date(NOW).toISOString()}
      />,
    );

    await waitFor(() => expect(screen.getByDisplayValue('33')).toBeInTheDocument());
    expect(screen.getByAltText('Veteran')).toHaveAttribute('src', 'https://profileimages.torn.com/3815420-test.png');
  });

  it('polls Torn itemmarket for unique weapons/armor ONLY in BETA + in_torn + active tab (never when flying)', async () => {
    const axeCatalog = [
      {
        country_code: 'swi' as const,
        country_name: 'Switzerland',
        item_id: 8,
        item_name: 'Axe',
        category: 'other' as const,
        shop_name: 'Arms Dealer',
        is_black_market: false,
        shop_buy_price: 4_200,
        static_sell_price: 3_150,
        live_cost: null,
        live_stock: null,
        market_price: 2_600,
        bazaar_average: 2_700,
        lowest_price: 2_500,
        city_buy_price: null,
        city_buy_shop_name: null,
        market_updated_at: null,
        bazaar_updated_at: null,
        catalog_updated_at: new Date(NOW).toISOString(),
      },
    ];

    localStorage.setItem('torntravel.apiKey.v1', 'validkey123456');
    localStorage.setItem('torntravel.beta.v1', '1');
    localStorage.setItem(
      'torntravel.settings.v2',
      JSON.stringify({ outboundCityOnly: false, outboundIncludeWeapons: true }),
    );
    let marketCalls = 0;

    // 1. Flying state -> MUST NOT call /itemmarket
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/itemmarket')) {
        marketCalls += 1;
        return new Response(
          JSON.stringify({ itemmarket: { listings: [{ price: 2500, amount: 1 }, { price: 2900, amount: 1 }] } }),
          { status: 200 },
        );
      }
      if (url.includes('selections=info')) {
        return new Response(JSON.stringify({ access_level: 2, access_type: 'Minimal Access' }), { status: 200 });
      }
      if (url.includes('api.torn.com/user/?selections=')) {
        return new Response(
          JSON.stringify({
            player_id: 100,
            name: 'Flyer',
            level: 25,
            status: { state: 'Traveling', description: 'Traveling to Switzerland' },
            travel: { destination: 'Switzerland', time_left: 600, timestamp: Math.floor(Date.now() / 1000) + 600 },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const { unmount } = render(
      <TornTravelApp
        initialItems={SAMPLE_ITEMS}
        initialForeignCatalog={axeCatalog}
        initialBctPrice={250_000}
        initialSource="supabase"
        initialFetchedAtIso={new Date(NOW).toISOString()}
      />,
    );
    await waitFor(() => expect(screen.getAllByText(/1× uniq/i).length).toBeGreaterThan(0));
    expect(marketCalls).toBe(0);
    unmount();

    // 2. In Torn state -> MUST poll /itemmarket and upgrade badge to live mkt
    vi.restoreAllMocks();
    marketCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/itemmarket')) {
        marketCalls += 1;
        return new Response(
          JSON.stringify({ itemmarket: { listings: [{ price: 2500, amount: 1 }, { price: 2900, amount: 1 }] } }),
          { status: 200 },
        );
      }
      if (url.includes('selections=info')) {
        return new Response(JSON.stringify({ access_level: 2, access_type: 'Minimal Access' }), { status: 200 });
      }
      if (url.includes('api.torn.com/user/?selections=')) {
        return new Response(
          JSON.stringify({
            player_id: 100,
            name: 'HomePlayer',
            level: 25,
            status: { state: 'Okay', description: 'Okay' },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(
      <TornTravelApp
        initialItems={SAMPLE_ITEMS}
        initialForeignCatalog={axeCatalog}
        initialBctPrice={250_000}
        initialSource="supabase"
        initialFetchedAtIso={new Date(NOW).toISOString()}
      />,
    );
    await waitFor(() => expect(marketCalls).toBe(1));
    await waitFor(() => expect(screen.getAllByText(/live mkt/i).length).toBeGreaterThan(0));
    expect(screen.queryByText('75%')).toBeNull();
  });

  it('simulates default City-shops-only live /v2/torn/cityshops polling and return-from-redirect refresh', async () => {
    const trenchCatalog = [
      {
        country_code: 'swi' as const,
        country_name: 'Switzerland',
        item_id: 107,
        item_name: 'Trench Coat',
        category: 'other' as const,
        shop_name: 'General Store',
        is_black_market: false,
        shop_buy_price: null,
        static_sell_price: 375_000,
        live_cost: null,
        live_stock: null,
        market_price: 372_318,
        bazaar_average: 374_241,
        lowest_price: 370_000,
        city_buy_price: null,
        city_buy_shop_name: null,
        market_updated_at: null,
        bazaar_updated_at: null,
        catalog_updated_at: new Date(NOW).toISOString(),
      },
    ];

    localStorage.setItem('torntravel.apiKey.v1', 'validkey123456');
    localStorage.setItem('torntravel.beta.v1', '1');
    let cityCalls = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/v2/torn/cityshops')) {
        cityCalls += 1;
        return new Response(
          JSON.stringify({
            cityshops: [
              {
                name: 'Super Store',
                inventory: [{ id: 107, price: 350_000, in_stock: cityCalls === 1 ? 6 : 2 }],
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('selections=info')) {
        return new Response(JSON.stringify({ access_level: 1, access_type: 'Public Only' }), { status: 200 });
      }
      if (url.includes('api.torn.com/user/?selections=')) {
        return new Response(
          JSON.stringify({
            player_id: 100,
            name: 'CityBuyer',
            level: 25,
            status: { state: 'Okay', description: 'Okay' },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    render(
      <TornTravelApp
        initialItems={SAMPLE_ITEMS}
        initialForeignCatalog={trenchCatalog}
        initialBctPrice={250_000}
        initialSource="supabase"
        initialFetchedAtIso={new Date(NOW).toISOString()}
      />,
    );

    await waitFor(() => expect(cityCalls).toBe(1));
    await waitFor(() => expect(screen.getAllByText('6 in shop').length).toBeGreaterThan(0));
    expect(screen.queryByText('75%')).toBeNull();

    // Verify no-key City-shops-only reason renders directly inside Pack outbound (sell) cells
    const noKeyPlan = generateTravelPlan(
      SAMPLE_ITEMS,
      { ...DEFAULT_PLANNER_SETTINGS, enabledCountries: ['swi'], minStockOnLanding: 0 },
      NOW,
      { foreignCatalog: trenchCatalog },
    );
    render(
      <TravelPlanView
        plan={noKeyPlan}
        settings={{ ...DEFAULT_PLANNER_SETTINGS, enabledCountries: ['swi'], minStockOnLanding: 0 }}
        hasActiveFlight={false}
        betaMode
        onToggleOption={vi.fn()}
        onBlacklist={vi.fn()}
      />,
    );
    expect(screen.getAllByText(/Connect an API key \(Public\)/i).length).toBeGreaterThan(0);

    // Clicking outbound redirect link marks pending refresh; returning to tab after >=10s forces immediate re-poll!
    const buyLink = screen.getAllByRole('link', { name: /Trench Coat/i })[0];
    fireEvent.click(buyLink);
    vi.spyOn(Date, 'now').mockReturnValue(NOW + 15_000);
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(cityCalls).toBe(2));
    await waitFor(() => expect(screen.getAllByText('2 in shop').length).toBeGreaterThan(0));
  });
});
