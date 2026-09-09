'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ALL_IRAN_CITIES,
  findIranCityByName,
  getIranCitiesForProvince,
  inferIranProvinceId,
  IRAN_PROVINCES,
  searchIranCities,
  type IranCity,
} from '../lib/reference/iran-locations';

type CityComboboxProps = {
  value: string;
  onChange: (cityName: string, city?: IranCity) => void;
  ariaLabel: string;
  placeholder: string;
  provinceId?: string;
  allowAll?: boolean;
  required?: boolean;
  disabled?: boolean;
};

type CityComboboxOption = {
  id: string;
  label: string;
  supportingText: string;
  city?: IranCity;
  provinceName?: string;
};

function CityCombobox({
  value,
  onChange,
  ariaLabel,
  placeholder,
  provinceId,
  allowAll = false,
  required = false,
  disabled = false,
}: CityComboboxProps) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const visibleValue = allowAll && value === ALL_IRAN_CITIES ? '' : value;
  const result = useMemo(() => searchIranCities(visibleValue, { provinceId, limit: 7 }), [provinceId, visibleValue]);
  const options = useMemo<readonly CityComboboxOption[]>(() => {
    const cityOptions = result.cities.map((city) => ({
      id: city.id,
      label: city.name,
      supportingText: city.provinceName,
      city,
    }));
    if (allowAll && !visibleValue) {
      return [{ id: 'all-iran-cities', label: ALL_IRAN_CITIES, supportingText: 'سراسر ایران' }, ...cityOptions];
    }
    if (allowAll && result.context === 'province' && result.provinceName) {
      return [{
        id: `province-${result.provinceName}`,
        label: `همه شهرهای استان ${result.provinceName}`,
        supportingText: 'فیلتر در سطح استان',
        provinceName: result.provinceName,
      }, ...cityOptions];
    }
    return cityOptions;
  }, [allowAll, result.cities, result.context, result.provinceName, visibleValue]);

  useEffect(() => {
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePress);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePress);
  }, []);

  const selectOption = (option: CityComboboxOption) => {
    inputRef.current?.setCustomValidity('');
    onChange(option.city?.name ?? (option.provinceName ? `استان ${option.provinceName}` : ALL_IRAN_CITIES), option.city);
    setOpen(false);
  };

  const panelTitle = result.context === 'province'
    ? `شهرهای پیشنهادی استان ${result.provinceName}`
    : !visibleValue
      ? provinceId ? 'شهرهای این استان' : 'شهرهای پرجست‌وجو'
      : 'نتیجه‌های شهر';

  return <div className={`city-combobox${disabled ? ' disabled' : ''}`} ref={rootRef}>
    <input
      ref={inputRef}
      className="city-combobox-input"
      value={visibleValue}
      role="combobox"
      aria-label={ariaLabel}
      aria-autocomplete="list"
      aria-expanded={open}
      aria-controls={listId}
      aria-activedescendant={open && options[activeIndex] ? `${listId}-${options[activeIndex].id}` : undefined}
      autoComplete="off"
      placeholder={placeholder}
      required={required}
      disabled={disabled}
      onFocus={() => {
        setActiveIndex(0);
        setOpen(true);
      }}
      onChange={(event) => {
        const next = event.target.value;
        const exact = next ? findIranCityByName(next, provinceId) : undefined;
        const provinceSelection = allowAll && next.startsWith('استان ') && IRAN_PROVINCES.some((province) => `استان ${province.name}` === next);
        event.currentTarget.setCustomValidity(!next || exact || provinceSelection ? '' : 'یکی از شهرها یا استان‌های پیشنهادی را انتخاب کنید.');
        onChange(next || (allowAll ? ALL_IRAN_CITIES : ''));
        setActiveIndex(0);
        setOpen(true);
      }}
      onBlur={(event) => {
        const exact = event.currentTarget.value ? findIranCityByName(event.currentTarget.value, provinceId) : undefined;
        const provinceSelection = allowAll && event.currentTarget.value.startsWith('استان ') && IRAN_PROVINCES.some((province) => `استان ${province.name}` === event.currentTarget.value);
        event.currentTarget.setCustomValidity(!event.currentTarget.value || exact || provinceSelection ? '' : 'یکی از شهرها یا استان‌های پیشنهادی را انتخاب کنید.');
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setOpen(true);
          setActiveIndex((current) => options.length ? (current + 1) % options.length : 0);
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          setOpen(true);
          setActiveIndex((current) => options.length ? (current - 1 + options.length) % options.length : 0);
        } else if (event.key === 'Enter' && open && options[activeIndex]) {
          event.preventDefault();
          selectOption(options[activeIndex]);
        } else if (event.key === 'Escape') {
          setOpen(false);
        }
      }}
    />
    <span className="city-combobox-chevron" aria-hidden="true">⌄</span>
    {open && <div className="city-combobox-panel" id={listId} role="listbox" aria-label="پیشنهادهای شهر">
      <div className="city-combobox-panel-head"><strong>{panelTitle}</strong><small>{result.context === 'province' ? 'برای انتخاب، نام شهر را بزنید' : `${options.length.toLocaleString('fa-IR')} انتخاب`}</small></div>
      {options.length > 0 ? <div className="city-combobox-options">
        {options.map((option, index) => <button
          id={`${listId}-${option.id}`}
          key={option.id}
          type="button"
          role="option"
          aria-selected={index === activeIndex}
          className={index === activeIndex ? 'active' : ''}
          onMouseDown={(event) => event.preventDefault()}
          onMouseEnter={() => setActiveIndex(index)}
          onClick={() => selectOption(option)}
        >
          <span className="city-combobox-pin" aria-hidden="true">⌖</span>
          <span><strong>{option.label}</strong><small>{option.supportingText}</small></span>
          <small className="city-combobox-kind">{option.provinceName ? 'استان' : option.city ? 'شهر' : 'کشور'}</small>
        </button>)}
      </div> : <p className="city-combobox-empty">شهری با این نام پیدا نشد؛ املای نام شهر را بررسی کنید.</p>}
    </div>}
  </div>;
}

type IranLocationFieldsProps = {
  city: string;
  onCityChange: (cityName: string, city?: IranCity) => void;
  provinceLabel?: string;
  cityLabel?: string;
  required?: boolean;
  helperText?: string;
};

export function IranLocationFields({
  city,
  onCityChange,
  provinceLabel = 'استان',
  cityLabel = 'شهر',
  required = false,
  helperText,
}: IranLocationFieldsProps) {
  const [selectedProvinceId, setSelectedProvinceId] = useState(() => inferIranProvinceId(city));
  const provinceId = city ? inferIranProvinceId(city) || selectedProvinceId : selectedProvinceId;

  return <>
    <label>
      <span>{provinceLabel}{required && <b> اجباری</b>}</span>
      <select className="iran-province-select" value={provinceId} required={required} onChange={(event) => {
        setSelectedProvinceId(event.target.value);
        onCityChange('');
      }}>
        <option value="">انتخاب استان</option>
        {IRAN_PROVINCES.map((province) => <option key={province.id} value={province.id}>{province.name}</option>)}
      </select>
    </label>
    <label>
      <span>{cityLabel}{required && <b> اجباری</b>}</span>
      <CityCombobox
        value={city}
        onChange={onCityChange}
        ariaLabel={cityLabel}
        placeholder={provinceId ? 'نام شهر را بنویسید' : 'ابتدا استان را انتخاب کنید'}
        provinceId={provinceId}
        required={required}
        disabled={!provinceId}
      />
      {helperText && <small>{helperText}</small>}
    </label>
  </>;
}

type IranCitySearchInputProps = {
  value: string;
  onChange: (cityName: string) => void;
  ariaLabel?: string;
  placeholder?: string;
};

export function IranCitySearchInput({ value, onChange, ariaLabel = 'شهر', placeholder = ALL_IRAN_CITIES }: IranCitySearchInputProps) {
  return <CityCombobox
    value={value}
    onChange={(cityName) => onChange(cityName)}
    ariaLabel={ariaLabel}
    placeholder={placeholder}
    allowAll
  />;
}

export function IranJurisdictionSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <select value={value} onChange={(event) => onChange(event.target.value)}>
    <option value="">انتخاب شهر یا استان</option>
    <option value="سراسر کشور">سراسر کشور</option>
    <optgroup label="استان‌ها">
      {IRAN_PROVINCES.map((province) => <option key={province.id} value={`استان ${province.name}`}>استان {province.name}</option>)}
    </optgroup>
    {IRAN_PROVINCES.map((province) => <optgroup key={province.id} label={`شهرهای ${province.name}`}>
      {getIranCitiesForProvince(province.id).map((city) => <option key={city.id} value={city.name}>{city.name}</option>)}
    </optgroup>)}
  </select>;
}
