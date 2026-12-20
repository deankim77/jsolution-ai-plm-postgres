"use client";

import {WorkspaceTooltip} from "./v2/workspace-tooltip";
import {FeatureSettingsProvider} from "./v2/feature-settings";
import NewWorkViewApp from "./v2/NewWorkViewApp";
import {ProductDataBridge} from "./v2/product-data-bridge";
import {PinnedTabsSettings} from "./v2/pinned-tabs-settings";
import "./v2/document-preview-fix.css";
import "./v2/right-panel-defaults.css";

export default function Home(){
  return <FeatureSettingsProvider><WorkspaceTooltip/><NewWorkViewApp/><ProductDataBridge/><PinnedTabsSettings/></FeatureSettingsProvider>;
}
