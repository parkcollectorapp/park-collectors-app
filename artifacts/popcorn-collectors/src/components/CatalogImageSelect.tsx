import { useMemo, useState } from 'react';
import { ChevronDown, ImageOff, Search } from 'lucide-react';
import './catalog-image-select.css';

export type CatalogImageOption = {
  id: string;
  name: string;
  year?: number | string | null;
  imageUrl?: string | null;
};

function CatalogThumbnail({ option, selected = false }: { option: CatalogImageOption; selected?: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={`catalog-image-option-photo ${selected ? 'is-selected' : ''}`}>
      {option.imageUrl && !failed
        ? <img src={option.imageUrl} alt="" loading="lazy" data-testid={`img-catalog-option-${option.id}`} onError={() => setFailed(true)} />
        : <ImageOff size={18} aria-hidden="true" />}
    </span>
  );
}

export function CatalogImageSelect({
  label,
  options,
  value,
  placeholder,
  testId,
  onChange,
}: {
  label: string;
  options: CatalogImageOption[];
  value: string;
  placeholder: string;
  testId: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find(option => option.id === value);
  const filteredOptions = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    if (!search) return options;
    return options.filter(option => `${option.name} ${option.year ?? ''}`.toLocaleLowerCase().includes(search));
  }, [options, query]);

  const choose = (id: string) => {
    onChange(id);
    setOpen(false);
    setQuery('');
  };

  return (
    <div className="catalog-image-select">
      <span className="catalog-image-select-label">{label}</span>
      <button
        type="button"
        className="input-night catalog-image-select-trigger"
        aria-expanded={open}
        aria-controls={`${testId}-options`}
        data-testid={testId}
        onClick={() => setOpen(current => !current)}
      >
        {selected && <CatalogThumbnail option={selected} selected />}
        <span className="catalog-image-select-value">
          {selected ? `${selected.name}${selected.year ? ` (${selected.year})` : ''}` : placeholder}
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <div className="catalog-image-select-menu" id={`${testId}-options`}>
          <label className="catalog-image-select-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Search catalog"
              aria-label={`Search ${label.toLowerCase()}`}
              data-testid={`${testId}-search`}
            />
          </label>
          <div className="catalog-image-select-options" role="group" aria-label={`${label} choices`}>
            <button type="button" className="catalog-image-select-option clear-option" onClick={() => choose('')} data-testid={`${testId}-clear`}>
              <span className="catalog-image-option-photo"><ImageOff size={17} aria-hidden="true" /></span>
              <span>{placeholder}</span>
            </button>
            {filteredOptions.map(option => (
              <button
                key={option.id}
                type="button"
                className={`catalog-image-select-option ${value === option.id ? 'is-current' : ''}`}
                aria-pressed={value === option.id}
                onClick={() => choose(option.id)}
                data-testid={`${testId}-option-${option.id}`}
              >
                <CatalogThumbnail option={option} />
                <span className="catalog-image-option-name">
                  <span>{option.name}</span>
                  {option.year && <small>{option.year}</small>}
                </span>
              </button>
            ))}
            {!filteredOptions.length && <p className="catalog-image-select-empty">No catalog items match that search.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
