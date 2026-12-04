// SPDX-License-Identifier: GPL-2.0-or-later
export interface ArchiveCheckResult {
  files: number;
  links: number;
  assets: number;
  problems: string[];
}

export function checkHelpTree(rootDir: string, platform: "windows" | "mac"): ArchiveCheckResult;
