
"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  UserRound,
  Moon,
  History,
  Archive,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Save,
  LockKeyhole,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import ThemeToggle from "@/components/ThemeToggle";
import AppLayout from "@/components/AppLayout";

type ActivityType = "OCR" | "STOCK" | "ARCHIVE" | "EXPORT";

type ActivityFilter = "ALL" | "OCR" | "STOCK" | "EXPORT";

type ActivityItem = {
  id: number;
  type: ActivityType | "PATIENT" | "FOLDER";
  action: string;
  details: string;
  entityType?: string | null;
  entityId?: string | null;
  createdAt: string;
};

type AccountStatus = {
  googleLinked: boolean;
  credentialLinked: boolean;
};

const RESTORED_ACTIVITY_STORAGE_KEY = "klaro-restored-activity-ids";

export default function SettingsPage() {
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user;

  const [profileOpen, setProfileOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  // Profile
  const [profileName, setProfileName] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");

  // Connected accounts
  const [googleLinked, setGoogleLinked] = useState(false);
  const [credentialLinked, setCredentialLinked] = useState(false);
  const [loadingAccountStatus, setLoadingAccountStatus] = useState(false);

  // Password
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");

  // History
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [activityFilter, setActivityFilter] =
    useState<ActivityFilter>("ALL");
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState("");

  // Archive
  const [archivedActivities, setArchivedActivities] = useState<
    ActivityItem[]
  >([]);
  const [loadingArchive, setLoadingArchive] = useState(false);
  const [archiveError, setArchiveError] = useState("");

  // Restore
  const [restoringActivityId, setRestoringActivityId] =
    useState<number | null>(null);
  const [restoredActivityIds, setRestoredActivityIds] = useState<number[]>(
    []
  );
  const [restoreMessage, setRestoreMessage] = useState("");
  const [restoreError, setRestoreError] = useState("");

  // Keep the profile input synchronized with the signed-in user.
  useEffect(() => {
    if (user?.name !== undefined) {
      setProfileName(user.name);
    }
  }, [user?.name]);

  // Load previously restored activity IDs from local storage.
  useEffect(() => {
    const savedIds = localStorage.getItem(
      RESTORED_ACTIVITY_STORAGE_KEY
    );

    if (savedIds) {
      try {
        const parsedIds: unknown = JSON.parse(savedIds);

        if (
          Array.isArray(parsedIds) &&
          parsedIds.every(
            (id): id is number => typeof id === "number"
          )
        ) {
          setRestoredActivityIds(parsedIds);
        }
      } catch {
        localStorage.removeItem(RESTORED_ACTIVITY_STORAGE_KEY);
      }
    }
  }, []);

  // Load linked account information when Profile is opened.
  useEffect(() => {
    if (!profileOpen) return;

    let cancelled = false;

    async function loadAccountStatus() {
      setLoadingAccountStatus(true);
      setProfileError("");

      try {
        const response = await fetch("/api/settings/profile");

        if (!response.ok) {
          throw new Error("Unable to load account connection status.");
        }

        const result: AccountStatus = await response.json();

        if (!cancelled) {
          setGoogleLinked(result.googleLinked);
          setCredentialLinked(result.credentialLinked);
        }
      } catch (err) {
        if (!cancelled) {
          setProfileError(
            err instanceof Error
              ? err.message
              : "Failed to load account status."
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingAccountStatus(false);
        }
      }
    }

    void loadAccountStatus();

    return () => {
      cancelled = true;
    };
  }, [profileOpen]);

  // Load activity history using the selected filter.
  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    setHistoryError("");

    try {
      const response = await fetch(
        `/api/activity?type=${activityFilter}`
      );

      if (!response.ok) {
        throw new Error("Unable to load activity history.");
      }

      const result = await response.json();

      // Archive records are displayed in the separate Archive section.
      setActivities(
        (result.activities || []).filter(
          (activity: ActivityItem) => activity.type !== "ARCHIVE"
        )
      );
    } catch (err) {
      setHistoryError(
        err instanceof Error
          ? err.message
          : "Failed to load activity history."
      );
    } finally {
      setLoadingHistory(false);
    }
  }, [activityFilter]);

  useEffect(() => {
    if (historyOpen) {
      void loadHistory();
    }
  }, [historyOpen, loadHistory]);

  // Load archived items separately from activity history.
  const loadArchive = useCallback(async () => {
    setLoadingArchive(true);
    setArchiveError("");

    try {
      const response = await fetch("/api/activity?type=ARCHIVE");

      if (!response.ok) {
        throw new Error("Unable to load archived items.");
      }

      const result = await response.json();

      setArchivedActivities(result.activities || []);
    } catch (err) {
      setArchiveError(
        err instanceof Error
          ? err.message
          : "Failed to load archived items."
      );
    } finally {
      setLoadingArchive(false);
    }
  }, []);

  useEffect(() => {
    if (archiveOpen) {
      void loadArchive();
    }
  }, [archiveOpen, loadArchive]);

  // Restore an archived patient, clinic folder, or document.
  async function restoreActivity(activity: ActivityItem) {
    if (!activity.entityType || !activity.entityId) {
      setRestoreError("Unable to identify the archived item.");
      return;
    }

    const endpointMap: Record<string, string> = {
      PATIENT: "patients",
      FOLDER: "clinic-folders",
      DOCUMENT: "documents",
    };

    const endpoint = endpointMap[activity.entityType];

    if (!endpoint) {
      setRestoreError("This archived item cannot be restored here.");
      return;
    }

    setRestoringActivityId(activity.id);
    setRestoreMessage("");
    setRestoreError("");

    try {
      const response = await fetch(
        `/api/${endpoint}/${activity.entityId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            isArchived: false,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message || "Unable to restore the archived item."
        );
      }

      // Save the restored activity ID so the button stays replaced
      // with the Restored label after refreshing the page.
      setRestoredActivityIds((previous) => {
        const updatedIds = [
          ...new Set([...previous, activity.id]),
        ];

        localStorage.setItem(
          RESTORED_ACTIVITY_STORAGE_KEY,
          JSON.stringify(updatedIds)
        );

        return updatedIds;
      });

      setRestoreMessage("Item restored successfully.");

      await loadArchive();
    } catch (err) {
      setRestoreError(
        err instanceof Error
          ? err.message
          : "Failed to restore the archived item."
      );
    } finally {
      setRestoringActivityId(null);
    }
  }

  // Save the display name.
  async function saveProfile() {
    const trimmedName = profileName.trim();

    if (!trimmedName) {
      setProfileError("Display name cannot be empty.");
      return;
    }

    setSavingProfile(true);
    setProfileMessage("");
    setProfileError("");

    try {
      const { error } = await authClient.updateUser({
        name: trimmedName,
      });

      if (error) {
        throw new Error(error.message || "Unable to update profile.");
      }

      setProfileName(trimmedName);
      setProfileMessage("Profile updated successfully.");
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : "Failed to update profile."
      );
    } finally {
      setSavingProfile(false);
    }
  }

  // Change the account password.
  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setPasswordMessage("");
    setPasswordError("");

    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }

    setChangingPassword(true);

    try {
      const { error } = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      });

      if (error) {
        throw new Error(error.message || "Unable to change password.");
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordMessage("Password changed successfully.");
      setPasswordOpen(false);
    } catch (err) {
      setPasswordError(
        err instanceof Error ? err.message : "Failed to change password."
      );
    } finally {
      setChangingPassword(false);
    }
  }

  const initials = user?.name
    ? user.name
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0])
        .join("")
        .toUpperCase()
    : "U";

  return (
    <AppLayout>
      <div className="min-h-screen bg-gray-50 px-4 py-8 sm:px-6 lg:px-8 dark:bg-gray-950">
        <div className="mx-auto max-w-5xl">
          {/* PAGE HEADING */}
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
              Settings
            </h1>
            <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
              Manage your account, appearance, and activity history.
            </p>
          </div>

          <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
            {/* PROFILE DROPDOWN */}
            <section>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((previous) => !previous);
                  setProfileMessage("");
                  setProfileError("");
                }}
                aria-expanded={profileOpen}
                className="flex w-full items-center justify-between gap-4 p-6 text-left transition-colors hover:bg-gray-50 sm:p-8 dark:hover:bg-gray-800/50"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                    <UserRound size={21} />
                  </div>

                  <div>
                    <h2 className="font-semibold text-gray-900 dark:text-white">
                      Profile
                    </h2>
                    <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                      Manage your account information.
                    </p>
                  </div>
                </div>

                <ChevronDown
                  size={20}
                  className={`shrink-0 text-gray-400 transition-transform duration-200 ${
                    profileOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {profileOpen && (
                <div className="border-t border-gray-200 bg-gray-50/70 p-6 sm:p-8 dark:border-gray-800 dark:bg-gray-950/40">
                  {/* PROFILE HEADER */}
                  <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xl font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                      {isPending ? (
                        <Loader2 className="animate-spin" size={24} />
                      ) : (
                        initials
                      )}
                    </div>

                    <div className="min-w-0">
                      {isPending ? (
                        <p className="text-sm text-gray-500">
                          Loading account details...
                        </p>
                      ) : (
                        <>
                          <p className="font-semibold text-gray-900 dark:text-white">
                            {user?.name || "Name unavailable"}
                          </p>
                          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                            {user?.email || "Email unavailable"}
                          </p>
                        </>
                      )}

                      <p className="mt-2 text-xs text-gray-400">
                        Signed-in Klaro account
                      </p>
                    </div>
                  </div>

                  <div className="mt-7 max-w-2xl space-y-5">
                    {/* DISPLAY NAME */}
                    <div>
                      <label
                        htmlFor="profileName"
                        className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300"
                      >
                        Display Name
                      </label>
                      <input
                        id="profileName"
                        type="text"
                        value={profileName}
                        onChange={(event) => {
                          setProfileName(event.target.value);
                          setProfileMessage("");
                          setProfileError("");
                        }}
                        disabled={isPending || savingProfile}
                        className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm text-gray-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-white dark:focus:ring-blue-950"
                        placeholder="Enter your display name"
                      />
                    </div>

                    {/* EMAIL */}
                    <div>
                      <label
                        htmlFor="profileEmail"
                        className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300"
                      >
                        Email Address
                      </label>
                      <input
                        id="profileEmail"
                        type="email"
                        value={user?.email || ""}
                        disabled
                        className="w-full rounded-lg border border-gray-200 bg-gray-100 px-4 py-2.5 text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400"
                      />
                      <p className="mt-1 text-xs text-gray-400">
                        Email address cannot be changed here.
                      </p>
                    </div>

                    {/* CONNECTED ACCOUNTS */}
                    <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
                      <h3 className="font-medium text-gray-900 dark:text-white">
                        Connected Accounts
                      </h3>

                      {loadingAccountStatus ? (
                        <p className="mt-3 flex items-center gap-2 text-sm text-gray-500">
                          <Loader2 size={16} className="animate-spin" />
                          Checking linked accounts...
                        </p>
                      ) : (
                        <div className="mt-3 space-y-2 text-sm">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-gray-600 dark:text-gray-300">
                              Google
                            </span>
                            <span
                              className={
                                googleLinked
                                  ? "font-medium text-green-600"
                                  : "text-gray-400"
                              }
                            >
                              {googleLinked ? "Connected" : "Not connected"}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-3">
                            <span className="text-gray-600 dark:text-gray-300">
                              Email and password
                            </span>
                            <span
                              className={
                                credentialLinked
                                  ? "font-medium text-green-600"
                                  : "text-gray-400"
                              }
                            >
                              {credentialLinked ? "Available" : "Not connected"}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* PROFILE FEEDBACK */}
                    {profileMessage && (
                      <div className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-700 dark:bg-green-950/30 dark:text-green-400">
                        <CheckCircle2 size={18} />
                        {profileMessage}
                      </div>
                    )}

                    {profileError && (
                      <div className="flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-400">
                        <AlertCircle size={18} />
                        {profileError}
                      </div>
                    )}

                    {/* PROFILE AND PASSWORD ACTIONS */}
                    <div className="flex flex-wrap items-center gap-3">
                      {/* SAVE PROFILE */}
                      <button
                        type="button"
                        onClick={() => void saveProfile()}
                        disabled={
                          savingProfile || isPending || !profileName.trim()
                        }
                        className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {savingProfile ? (
                          <Loader2 size={17} className="animate-spin" />
                        ) : (
                          <Save size={17} />
                        )}
                        {savingProfile ? "Saving..." : "Save Profile"}
                      </button>

                      {/* CHANGE PASSWORD */}
                      {credentialLinked ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPasswordOpen((previous) => !previous);
                            setPasswordMessage("");
                            setPasswordError("");
                          }}
                          className="flex items-center justify-center gap-2 rounded-lg border border-blue-600 px-5 py-2.5 text-sm font-medium text-blue-600 transition hover:bg-blue-50 dark:border-blue-400 dark:text-blue-400 dark:hover:bg-blue-950/40"
                        >
                          <LockKeyhole size={17} />
                          {passwordOpen
                            ? "Cancel Password Change"
                            : "Change Password"}
                        </button>
                      ) : (
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                          Password changes are unavailable because this
                          account does not have an email-and-password login.
                        </p>
                      )}
                    </div>

                    {/* CHANGE PASSWORD FORM */}
                    {credentialLinked && passwordOpen && (
                      <form
                        onSubmit={handleChangePassword}
                        className="max-w-xl space-y-4 border-t border-gray-200 pt-5 dark:border-gray-800"
                      >
                        <div>
                          <label
                            htmlFor="currentPassword"
                            className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300"
                          >
                            Current Password
                          </label>
                          <input
                            id="currentPassword"
                            type="password"
                            autoComplete="current-password"
                            required
                            value={currentPassword}
                            onChange={(event) =>
                              setCurrentPassword(event.target.value)
                            }
                            className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm text-gray-900 outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="newPassword"
                            className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300"
                          >
                            New Password
                          </label>
                          <input
                            id="newPassword"
                            type="password"
                            autoComplete="new-password"
                            required
                            minLength={8}
                            value={newPassword}
                            onChange={(event) =>
                              setNewPassword(event.target.value)
                            }
                            className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm text-gray-900 outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="confirmPassword"
                            className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300"
                          >
                            Confirm New Password
                          </label>
                          <input
                            id="confirmPassword"
                            type="password"
                            autoComplete="new-password"
                            required
                            minLength={8}
                            value={confirmPassword}
                            onChange={(event) =>
                              setConfirmPassword(event.target.value)
                            }
                            className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm text-gray-900 outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                          />
                        </div>

                        {passwordMessage && (
                          <p className="text-sm text-green-600">
                            {passwordMessage}
                          </p>
                        )}

                        {passwordError && (
                          <p className="text-sm text-red-600">
                            {passwordError}
                          </p>
                        )}

                        <button
                          type="submit"
                          disabled={changingPassword}
                          className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
                        >
                          {changingPassword && (
                            <Loader2 size={17} className="animate-spin" />
                          )}
                          {changingPassword
                            ? "Changing..."
                            : "Update Password"}
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              )}
            </section>

            <div className="border-t border-gray-200 dark:border-gray-800" />

            {/* DARK MODE */}
            <section className="flex items-center justify-between gap-4 p-6 sm:p-8">
              <div className="flex min-w-0 items-center gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                  <Moon size={21} />
                </div>

                <div>
                  <h2 className="font-semibold text-gray-900 dark:text-white">
                    Dark Mode
                  </h2>
                  <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                    Change the appearance of Klaro.
                  </p>
                </div>
              </div>

              <ThemeToggle />
            </section>

            <div className="border-t border-gray-200 dark:border-gray-800" />

            {/* ARCHIVE DROPDOWN */}
            <section>
              <button
                type="button"
                onClick={() => {
                  setArchiveOpen((previous) => !previous);
                  setArchiveError("");
                  setRestoreMessage("");
                  setRestoreError("");
                }}
                aria-expanded={archiveOpen}
                className="flex w-full items-center justify-between gap-4 p-6 text-left transition-colors hover:bg-gray-50 sm:p-8 dark:hover:bg-gray-800/50"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                    <Archive size={21} />
                  </div>

                  <div>
                    <h2 className="font-semibold text-gray-900 dark:text-white">
                      Archive
                    </h2>
                    <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                      View and restore archived patients, folders, and documents.
                    </p>
                  </div>
                </div>

                <ChevronDown
                  size={20}
                  className={`shrink-0 text-gray-400 transition-transform duration-200 ${
                    archiveOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {archiveOpen && (
                <div className="border-t border-gray-200 bg-gray-50/70 p-6 sm:p-8 dark:border-gray-800 dark:bg-gray-950/40">
                  {/* REFRESH */}
                  <div className="mb-6 flex justify-end">
                    <button
                      type="button"
                      onClick={() => void loadArchive()}
                      disabled={loadingArchive}
                      className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-600 transition hover:bg-white disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                    >
                      Refresh
                    </button>
                  </div>

                  {/* ARCHIVE ERROR */}
                  {archiveError && (
                    <div className="mb-4 flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-400">
                      <AlertCircle size={18} />
                      {archiveError}
                    </div>
                  )}

                  {/* RESTORE FEEDBACK */}
                  {restoreMessage && (
                    <div className="mb-4 flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-700 dark:bg-green-950/30 dark:text-green-400">
                      <CheckCircle2 size={18} />
                      {restoreMessage}
                    </div>
                  )}

                  {restoreError && (
                    <div className="mb-4 flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-400">
                      <AlertCircle size={18} />
                      {restoreError}
                    </div>
                  )}

                  {/* ARCHIVED ITEMS TABLE */}
                  <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
                    {loadingArchive ? (
                      <div className="flex items-center justify-center gap-2 py-12 text-sm text-gray-500">
                        <Loader2 size={20} className="animate-spin" />
                        Loading archived items...
                      </div>
                    ) : archivedActivities.length === 0 ? (
                      <div className="py-12 text-center">
                        <Archive
                          size={30}
                          className="mx-auto mb-3 text-gray-400"
                        />
                        <p className="font-medium text-gray-700 dark:text-gray-200">
                          No archived items
                        </p>
                        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                          Archived patients, folders, and documents will appear here.
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                            <tr>
                              <th className="px-5 py-4 font-semibold">
                                When
                              </th>
                              <th className="px-5 py-4 font-semibold">
                                Action
                              </th>
                              <th className="px-5 py-4 font-semibold">
                                Details
                              </th>
                            </tr>
                          </thead>

                          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                            {archivedActivities.map((activity) => (
                              <tr
                                key={activity.id}
                                className="transition-colors hover:bg-gray-50 dark:hover:bg-gray-800/40"
                              >
                                <td className="whitespace-nowrap px-5 py-4 text-gray-500 dark:text-gray-400">
                                  {new Date(
                                    activity.createdAt
                                  ).toLocaleString(undefined, {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                  })}
                                </td>

                                <td className="whitespace-nowrap px-5 py-4 font-medium text-gray-900 dark:text-white">
                                  {activity.action}
                                </td>

                                <td className="min-w-[250px] px-5 py-4 text-gray-600 dark:text-gray-300">
                                  <div className="flex flex-wrap items-center justify-between gap-3">
                                    <span>{activity.details}</span>

                                    {activity.entityType &&
                                      activity.entityId &&
                                      (restoredActivityIds.includes(
                                        activity.id
                                      ) ? (
                                        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-green-50 px-4 py-2 text-xs font-medium text-green-700 dark:bg-green-950/30 dark:text-green-400">
                                          <CheckCircle2 size={14} />
                                          Restored
                                        </span>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void restoreActivity(activity)
                                          }
                                          disabled={
                                            restoringActivityId !== null
                                          }
                                          className="shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                          {restoringActivityId ===
                                          activity.id ? (
                                            <span className="flex items-center gap-2">
                                              <Loader2
                                                size={14}
                                                className="animate-spin"
                                              />
                                              Restoring...
                                            </span>
                                          ) : (
                                            "Restore"
                                          )}
                                        </button>
                                      ))}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <p className="mt-3 text-xs text-gray-400">
                    Archived items are listed here until they are restored.
                  </p>
                </div>
              )}
            </section>

            <div className="border-t border-gray-200 dark:border-gray-800" />

            {/* HISTORY DROPDOWN */}
            <section>
              <button
                type="button"
                onClick={() => {
                  setHistoryOpen((previous) => !previous);
                  setHistoryError("");
                }}
                aria-expanded={historyOpen}
                className="flex w-full items-center justify-between gap-4 p-6 text-left transition-colors hover:bg-gray-50 sm:p-8 dark:hover:bg-gray-800/50"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                    <History size={21} />
                  </div>

                  <div>
                    <h2 className="font-semibold text-gray-900 dark:text-white">
                      History
                    </h2>
                    <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                      View your recent activities in Klaro.
                    </p>
                  </div>
                </div>

                <ChevronDown
                  size={20}
                  className={`shrink-0 text-gray-400 transition-transform duration-200 ${
                    historyOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {historyOpen && (
                <div className="border-t border-gray-200 bg-gray-50/70 p-6 sm:p-8 dark:border-gray-800 dark:bg-gray-950/40">
                  {/* FILTERS AND REFRESH */}
                  <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          "ALL",
                          "OCR",
                          "STOCK",
                          "EXPORT",
                        ] as ActivityFilter[]
                      ).map((filter) => (
                        <button
                          key={filter}
                          type="button"
                          onClick={() => {
                            setActivityFilter(filter);
                          }}
                          className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                            activityFilter === filter
                              ? "bg-blue-600 text-white"
                              : "border border-gray-200 bg-white text-gray-600 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"
                          }`}
                        >
                          {filter === "ALL"
                            ? "All"
                            : filter.charAt(0) +
                              filter.slice(1).toLowerCase()}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => void loadHistory()}
                      disabled={loadingHistory}
                      className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-600 transition hover:bg-white disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                    >
                      Refresh
                    </button>
                  </div>

                  {/* HISTORY ERROR */}
                  {historyError && (
                    <div className="mb-4 flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-400">
                      <AlertCircle size={18} />
                      {historyError}
                    </div>
                  )}

                  {/* ACTIVITY TABLE */}
                  <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
                    {loadingHistory ? (
                      <div className="flex items-center justify-center gap-2 py-12 text-sm text-gray-500">
                        <Loader2 size={20} className="animate-spin" />
                        Loading activity history...
                      </div>
                    ) : activities.length === 0 ? (
                      <div className="py-12 text-center">
                        <History
                          size={30}
                          className="mx-auto mb-3 text-gray-400"
                        />
                        <p className="font-medium text-gray-700 dark:text-gray-200">
                          No activity found
                        </p>
                        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                          Your recorded activities will appear here.
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                            <tr>
                              <th className="px-5 py-4 font-semibold">
                                When
                              </th>
                              <th className="px-5 py-4 font-semibold">
                                Action
                              </th>
                              <th className="px-5 py-4 font-semibold">
                                Details
                              </th>
                            </tr>
                          </thead>

                          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                            {activities.map((activity) => (
                              <tr
                                key={activity.id}
                                className="transition-colors hover:bg-gray-50 dark:hover:bg-gray-800/40"
                              >
                                <td className="whitespace-nowrap px-5 py-4 text-gray-500 dark:text-gray-400">
                                  {new Date(
                                    activity.createdAt
                                  ).toLocaleString(undefined, {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                  })}
                                </td>

                                <td className="whitespace-nowrap px-5 py-4 font-medium text-gray-900 dark:text-white">
                                  {activity.action}
                                </td>

                                <td className="min-w-[250px] px-5 py-4 text-gray-600 dark:text-gray-300">
                                  {activity.details}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <p className="mt-3 text-xs text-gray-400">
                    Showing the latest recorded activities.
                  </p>
                </div>
              )}
            </section>
          </div>

          <p className="mt-5 text-center text-xs text-gray-400">
            Klaro · School Clinic Document Management System
          </p>
        </div>
      </div>
    </AppLayout>
  );
}
