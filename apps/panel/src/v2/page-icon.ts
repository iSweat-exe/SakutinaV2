"use client";

import { createContext } from "react";
import type { IconName } from "./icon-paths";

/** The icon of the sidebar entry of the current page: the page title carries the same one. */
export const PageIconContext = createContext<IconName | null>(null);
