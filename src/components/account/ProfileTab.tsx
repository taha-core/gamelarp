import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Upload } from "@/components/Upload";
import { Avatar } from "@/components/community/PlayerName";
import { Setting, Toggle } from "@/components/account/Setting";
import { useFailure, useSession, useShelf } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { useSettings } from "@/hooks/use-settings";
import { badgesQueryOptions, pointsQueryOptions } from "@/lib/achievements";
import { mediaUrl } from "@/lib/api";
import { communityApi, myProfileQueryOptions, type MyProfile } from "@/lib/community";
import { notify } from "@/lib/notify";

/** What a player puts on their page. Who sees the page is decided under Privacy. */
export default function ProfileTab() {
  const profile = useQuery(myProfileQueryOptions);
  if (profile.isPending) return <div className="ghost-box" role="status" aria-label="Loading" />;
  if (profile.isError) {
    return (
      <p className="form-error" role="alert">
        {profile.error.message}
      </p>
    );
  }
  return <ProfileForm profile={profile.data} />;
}

function ProfileForm({ profile }: { profile: MyProfile }) {
  const queryClient = useQueryClient();
  const fail = useFailure();
  const { user } = useSession();
  const settings = useSettings();
  const { collections } = useShelf();
  const awards = useFeature("achievements");
  const [name, setName] = useState(profile.displayName ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [busy, setBusy] = useState(false);
  if (!user) return null;

  const run = async (change: Promise<MyProfile>, done?: string) => {
    setBusy(true);
    try {
      queryClient.setQueryData(myProfileQueryOptions.queryKey, await change);
      if (done) notify.success(done);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };
  const save = (changes: Partial<MyProfile>, done?: string) =>
    run(communityApi.saveProfile(changes), done);
  const hidden = settings?.profileVisibility === "PRIVATE";

  return (
    <div className="settings">
      <p className="lead">
        {hidden
          ? "Your page is private, so only you see it. "
          : settings?.profileVisibility === "FRIENDS"
            ? "Friends see your page, others only your name and picture. "
            : "Everyone can see your page. "}
        <Link className="text-link" to="/account" search={{ view: "privacy" }}>
          Change who sees it
        </Link>
        <Link className="text-link" to="/players/$username" params={{ username: user.username }}>
          Open your page
        </Link>
      </p>
      <Setting title="Picture" text="A JPEG or PNG. It is cut to a square">
        <Avatar player={{ ...user, avatar: profile.avatar }} size={96} />
        <Upload
          label={profile.avatar ? "Change picture" : "Add a picture"}
          busy={busy}
          onFile={(file) => run(communityApi.uploadPicture("avatar", file), "Picture saved")}
        />
        {profile.avatar && (
          <button
            type="button"
            className="btn sm ghost"
            disabled={busy}
            onClick={() => void run(communityApi.removePicture("avatar"))}
          >
            Remove picture
          </button>
        )}
      </Setting>
      <Setting
        title="Banner"
        text="Four times as wide as it is high. Without one, your page shows the art of a favourite game"
      >
        {profile.banner && (
          <img className="banner-now" src={mediaUrl(profile.banner)} alt="Your banner" />
        )}
        <Upload
          label={profile.banner ? "Change banner" : "Add a banner"}
          busy={busy}
          onFile={(file) => run(communityApi.uploadPicture("banner", file), "Banner saved")}
        />
        {profile.banner && (
          <button
            type="button"
            className="btn sm ghost"
            disabled={busy}
            onClick={() => void run(communityApi.removePicture("banner"))}
          >
            Remove banner
          </button>
        )}
      </Setting>
      <Setting title="About you" text="Your username always stays next to the name you pick here">
        <form
          className="form one"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void save({ displayName: name, bio }, "Profile saved");
          }}
        >
          <label className="fld">
            <span>Name to show</span>
            <input
              name="displayName"
              maxLength={40}
              placeholder={user.username}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="fld">
            <span>Bio</span>
            <textarea
              name="bio"
              rows={3}
              maxLength={300}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
            />
            <small className="fld-count">{bio.length} / 300</small>
          </label>
          <button type="submit" className="btn sm fit-content" disabled={busy}>
            Save
          </button>
        </form>
      </Setting>
      <Setting
        title="On your page"
        text="Favourite games only show to people who may see your games, under Privacy"
      >
        <div className="stack-s">
          <Toggle
            label="How many games you track and finished"
            on={profile.showStats}
            onChange={(showStats) => void save({ showStats })}
          />
          <Toggle
            label="Your reviews"
            on={profile.showReviews}
            onChange={(showReviews) => void save({ showReviews })}
          />
          <Toggle
            label="Your badges"
            on={profile.showBadges}
            onChange={(showBadges) => void save({ showBadges })}
          />
        </div>
      </Setting>
      {awards && <Awards profile={profile} busy={busy} save={save} />}
      <Setting
        title="Collections"
        text="Up to six. Each keeps its own setting for who can see it, so a private one stays hidden"
      >
        {collections.length === 0 && (
          <p className="meta">You have none yet. Make one in your library</p>
        )}
        <div className="chips">
          {collections.map(({ id, name: title, visibility }) => {
            const on = profile.collections.includes(id);
            return (
              <button
                key={id}
                type="button"
                className="chip"
                aria-pressed={on}
                disabled={busy || (!on && profile.collections.length >= 6)}
                onClick={() =>
                  void save({
                    collections: on
                      ? profile.collections.filter((c) => c !== id)
                      : [...profile.collections, id],
                  })
                }
              >
                {title}
                {visibility === "PRIVATE" && <span className="n">Only you</span>}
              </button>
            );
          })}
        </div>
      </Setting>
    </div>
  );
}

/** The title to wear and the badges that come first. Only earned ones can be picked. */
function Awards({
  profile,
  busy,
  save,
}: {
  profile: MyProfile;
  busy: boolean;
  save: (changes: Partial<MyProfile>) => Promise<void>;
}) {
  const badges = useQuery(badgesQueryOptions).data ?? [];
  const mine = useQuery(pointsQueryOptions).data?.badges ?? [];
  const earned = badges.filter(({ key }) => mine.some((b) => b.key === key && b.earnedAt));
  const titles = earned.filter((badge) => badge.title);
  return (
    <Setting
      title="Title and badges"
      text="Up to six badges come first, in the order you pick them"
    >
      {earned.length === 0 && (
        <p className="meta">
          <Link className="text-link" to="/my-library" search={{ view: "achievements" }}>
            Earn a badge first
          </Link>
        </p>
      )}
      {titles.length > 0 && (
        <select
          aria-label="Title"
          disabled={busy}
          value={profile.title ?? ""}
          onChange={(e) => void save({ title: e.target.value })}
        >
          <option value="">No title</option>
          {titles.map((badge) => (
            <option key={badge.key} value={badge.key}>
              {badge.title}
            </option>
          ))}
        </select>
      )}
      <div className="chips">
        {earned.map(({ key, name }) => {
          const at = profile.showcase.indexOf(key);
          return (
            <button
              key={key}
              type="button"
              className="chip"
              aria-pressed={at >= 0}
              disabled={busy || (at < 0 && profile.showcase.length >= 6)}
              onClick={() =>
                void save({
                  showcase:
                    at >= 0
                      ? profile.showcase.filter((k) => k !== key)
                      : [...profile.showcase, key],
                })
              }
            >
              {name}
              {at >= 0 && <span className="n">{at + 1}</span>}
            </button>
          );
        })}
      </div>
    </Setting>
  );
}
