// SPDX-License-Identifier: GPL-2.0-or-later
export interface ReleasePinsInput {
  tag: string;
  changelog: string;
  components: {
    components?: Record<string, { version?: string } | undefined>;
  };
}

export interface ReleasePinsResult {
  version: string;
  problems: string[];
}

export function compareSemver(a: string, b: string): number;
export function extractChangelogSection(changelog: string, version: string): string | null;
export function checkReleasePins(input: ReleasePinsInput): ReleasePinsResult;
