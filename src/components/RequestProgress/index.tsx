import Badge from '@app/components/Common/Badge';
import defineMessages from '@app/utils/defineMessages';
import type { RequestProgress as State } from '@server/lib/requestProgress';
import { useIntl } from 'react-intl';
import useSWR from 'swr';

const messages = defineMessages('components.RequestProgress', {
  downloaded: 'Downloaded',
  downloading: 'Downloading',
  notsearched: 'Not searched yet',
  nodownload: 'Searched, no download found',
  unmonitored: 'Not monitored in Whisparr',
  missing: 'Not in Whisparr, retried tomorrow morning',
});

const RequestProgress = ({ requestId }: { requestId: number }) => {
  const intl = useIntl();
  const { data } = useSWR<{ state: State | null }>(
    `/api/v1/request/${requestId}/progress`,
    { refreshInterval: 30000 }
  );

  if (!data?.state) return null;

  return (
    <Badge
      badgeType={
        data.state === 'nodownload' || data.state === 'missing'
          ? 'warning'
          : 'default'
      }
    >
      {intl.formatMessage(messages[data.state])}
    </Badge>
  );
};

export default RequestProgress;
