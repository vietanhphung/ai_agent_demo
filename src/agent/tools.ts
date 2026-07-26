import {tool} from 'ai';
import { z } from 'zod/v3';
import type {Page} from 'playwright';

export function buildFormTool(page: Page) {
    return {

        snapshotPage: tool({
            description: "Get the current page snapshot of the page. Use this to see what fields/buttons/sections are currently visible before deciding what to do next.",
            inputSchema: z.object({}),
            execute: async () => {
                try {
                    return await page.locator('body').ariaSnapshot();
                } catch (error) {
                    const message = error instanceof Error ? error.message : String(error);
                    return { error: `Failed to snapshot page: ${message}` };
                }
            }
        }),

        fillField: tool({
            description: "Fill in text input fields by its visible label.",
            inputSchema: z.object({label: z.string(), value: z.string()}),
            execute: async ({label, value}) => {
                try {
                    const field = page.getByLabel(label);
                    const inputType = await field.getAttribute("type");
                    if (inputType === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
                        return { error: `Date fields require YYYY-MM-DD format, got "${value}"` };
                    }
                    await field.fill(value);
                    return {field: label };
                } catch (error) {
                    const message = error instanceof Error ? error.message : String(error);
                    return { error: `Failed to fill field "${label}": ${message}` };
                }
            }
        }),

        selectOption: tool({
            description: "Select an option from a dropdown by its visible label.",
            inputSchema: z.object({label: z.string(), option: z.string()}),
            execute: async ({label, option}) => {
                try {
                    const field = page.getByLabel(label);
                    await field.selectOption({label: option});
                    return {field: label, option};
                } catch (error) {
                    const message = error instanceof Error ? error.message : String(error);
                    return { error: `Failed to select option "${option}" for field "${label}": ${message}` };
                }
            }
        }),

        expandSection: tool({
            description: "Scroll to and expand a collapsed section by its visible heading text. Use this to reveal hidden fields/buttons/sections.",
            inputSchema: z.object({sectionName: z.string()}),
            execute: async ({sectionName}) => {
                try {
                    const header = page.getByRole('button', { name: sectionName });
                    await header.scrollIntoViewIfNeeded();
                    await header.click();
                    return {expanded: sectionName};
                }
                catch (error) {
                    const message = error instanceof Error ? error.message : String(error);
                    return { error: `Failed to expand section "${sectionName}": ${message}` };
                }
            }
        }),

        clickButton: tool({
            description: "Click a button that is not a section header.",
            inputSchema: z.object({buttonText: z.string()}),
            execute: async ({buttonText}) => {
                try {
                    const button = page.getByRole('button', { name: buttonText });
                    await button.scrollIntoViewIfNeeded();
                    await button.click();
                    return {clicked: buttonText};
                }
                catch (error) {
                    const message = error instanceof Error ? error.message : String(error);
                    return { error: `Failed to click button "${buttonText}": ${message}` };
                }
            }
        }),

    };


}