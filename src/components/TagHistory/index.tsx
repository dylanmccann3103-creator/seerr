import { serializeTagParam } from '@app/components/Discover/constants';
import { useBatchUpdateQueryParams } from '@app/hooks/useUpdateQueryParams';
import defineMessages from '@app/utils/defineMessages';
import type { TagHistory as History, Tag } from '@app/utils/tagHistory';
import { addTagUse, topCombos } from '@app/utils/tagHistory';
import { useEffect, useState } from 'react';
import { useIntl } from 'react-intl';

const messages = defineMessages('components.TagHistory', {
  recent: 'Recent tags',
  combos: 'Top combinations',
});

// ponytail: per device (localStorage); move server-side if it must sync.
const STORAGE_KEY = 'tag-history';

const load = (): History => {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '');
    if (Array.isArray(stored.recent) && Array.isArray(stored.combos)) {
      return stored;
    }
  } catch {
    // Missing, corrupt or blocked storage: start empty.
  }
  return { recent: [], combos: [] };
};

const TagHistory = ({ tags }: { tags: Tag[] }) => {
  const intl = useIntl();
  const update = useBatchUpdateQueryParams({});
  const [history, setHistory] = useState<History>({ recent: [], combos: [] });
  const current = serializeTagParam(tags);

  useEffect(() => {
    const next = addTagUse(load(), tags);
    setHistory(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Private mode / full storage: the history is just not kept.
    }
    // `tags` is a new array each render; its serialized form is what changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  const row = (label: string, items: Tag[][]) =>
    items.length > 0 && (
      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        <span className="shrink-0 text-xs text-gray-400">{label}</span>
        {items.map((item) => (
          <button
            key={item.map((t) => t.id).join(',')}
            type="button"
            className="shrink-0 rounded-full border border-gray-600 bg-gray-800 px-3 py-1 text-sm text-gray-200 hover:border-indigo-500"
            onClick={() =>
              update({
                tags: serializeTagParam(item),
                tagAnd: item.length > 1 ? '1' : undefined,
              })
            }
          >
            {item.map((t) => t.name).join(' + ')}
          </button>
        ))}
      </div>
    );

  return (
    <>
      {row(
        intl.formatMessage(messages.recent),
        history.recent.map((t) => [t])
      )}
      {row(
        intl.formatMessage(messages.combos),
        topCombos(history).map((c) => c.tags)
      )}
    </>
  );
};

export default TagHistory;
