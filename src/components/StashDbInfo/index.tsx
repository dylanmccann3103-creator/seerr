import type { StashDbProfile } from '@server/lib/stashDbProfile';

const StashDbInfo = ({ profile }: { profile?: StashDbProfile }) => {
  if (!profile || (!profile.facts.length && !profile.links.length)) return null;

  return (
    <div className="my-3 text-sm text-gray-300">
      {profile.facts.length > 0 && <div>{profile.facts.join(' · ')}</div>}
      {profile.links.length > 0 && (
        <div className="mt-1 flex flex-wrap justify-center gap-x-3 lg:justify-start">
          {profile.links.map((link) => (
            <a
              key={link.url}
              href={link.url}
              target="_blank"
              rel="noreferrer"
              className="text-indigo-400 hover:underline"
            >
              {link.name}
            </a>
          ))}
        </div>
      )}
    </div>
  );
};

export default StashDbInfo;
