import "server-only";
import { parseDevEmbedSamples, type DevEmbedSamples } from "./dev-embed-samples-schema";
import { callPanelFunction } from "../rpc";

/** Les données du développeur connecté, par serveur (jamais celles d'un autre membre). Appelle `panel_dev_embed_samples` avec sa session. Lève PanelForbiddenError / PanelDataError. */
export function getDevEmbedSamples(): Promise<DevEmbedSamples> {
  return callPanelFunction("panel_dev_embed_samples", {}, parseDevEmbedSamples);
}
