import {
  Rows,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
} from "@canva/app-ui-kit";
import { useState } from "react";
import { useIntl } from "react-intl";
import * as styles from "styles/components.css";
import { GridMapperTab } from "./grid_mapper/grid_mapper_tab";
import { InspectorTab } from "./inspector/inspector_tab";
import { ProductUpdateTab } from "./product_update/product_update_tab";
import { TemplatesTab } from "./templates/templates_tab";
import { useFlyerWorkspace } from "./workspace/use_flyer_workspace";

type TabId = "inspector" | "mapper" | "templates" | "update";

export const App = () => {
  const intl = useIntl();
  const ws = useFlyerWorkspace();
  const [tab, setTab] = useState<TabId>("inspector");
  // With a controlled `activeId`, the UI Kit's Tabs only report clicks
  // through each Tab's onClick.
  const select = (id: string) => setTab(id as TabId);

  return (
    <div className={styles.scrollContainer}>
      <Rows spacing="2u">
        <Tabs activeId={tab}>
          <Rows spacing="2u">
            <TabList>
              <Tab id="inspector" onClick={select}>
                {intl.formatMessage({
                  defaultMessage: "Inspector",
                  description: "Tab that lists every element on the page",
                })}
              </Tab>
              <Tab id="mapper" onClick={select}>
                {intl.formatMessage({
                  defaultMessage: "Grid Mapper",
                  description:
                    "Tab for drawing product regions and mapping fields",
                })}
              </Tab>
              <Tab id="templates" onClick={select}>
                {intl.formatMessage({
                  defaultMessage: "Templates",
                  description:
                    "Tab for saving, loading and importing templates",
                })}
              </Tab>
              <Tab id="update" onClick={select}>
                {intl.formatMessage({
                  defaultMessage: "Update Product",
                  description:
                    "Tab for changing one product's text on the page",
                })}
              </Tab>
            </TabList>
            <TabPanels>
              <TabPanel id="inspector">
                <InspectorTab />
              </TabPanel>
              <TabPanel id="mapper">
                <GridMapperTab ws={ws} />
              </TabPanel>
              <TabPanel id="templates">
                <TemplatesTab
                  ws={ws}
                  onShowSlot={(slotId) => {
                    ws.setUi({ mode: "map", slotId });
                    setTab("mapper");
                  }}
                />
              </TabPanel>
              <TabPanel id="update">
                <ProductUpdateTab ws={ws} />
              </TabPanel>
            </TabPanels>
          </Rows>
        </Tabs>
      </Rows>
    </div>
  );
};
