import { generateText, isStepCount } from "ai";
import { model } from "../_internal/setup";
import { buildFormTool } from "./tools";
import type { Page } from "playwright";

export interface RegistrationData {
    fullName: string;
    email: string;
    ticketType: string;
    organization?: string;

    preferredTrack?: string;
    workshop?: string;

    dietaryRestrictions?: string;
    accessibilityNeeds?: string;
}

export interface FormAgentResult {
    text: string;
    submitted: boolean;
    finishReason: string;
}

// Common verbs forms use for their final submit action. Checked as
// case-insensitive substrings against whatever button label the model
// actually clicked, so this generalizes beyond forms that literally say
// "Submit" without needing to inspect the DOM.
const DEFAULT_SUBMIT_LABELS = ["submit", "send", "confirm", "finish", "complete", "save", "register"];

export async function runRegistrationAgent(page: Page, formData: RegistrationData): Promise<FormAgentResult> {
    const instructions = "You are a helpful assistant that fills out conference registration web forms based on the provided attendee data. You have access to the following tools: snapshotPage, fillField, selectOption, expandSection, clickButton. Use these tools to interact with the web page and fill out the form accurately. Always confirm that the fields are filled correctly by taking snapshots of the page when necessary. Once all required fields are filled, click Register";
    const prompt = `Fill out the registration form with:
    Full Name: ${formData.fullName}
    Email: ${formData.email}
    Ticket Type: ${formData.ticketType}
    Organization: ${formData.organization ?? "N/A"}

    preferredTrack: ${formData.preferredTrack ?? "N/A"}
    workshop: ${formData.workshop ?? "N/A"}

    dietaryRestrictions: ${formData.dietaryRestrictions ?? "N/A"}
    accessibilityNeeds: ${formData.accessibilityNeeds ?? "N/A"};
    `
    const result = await generateText({
        model,
        instructions,
        prompt,
        stopWhen: isStepCount(30),
        tools: buildFormTool(page)
    });

    // Ground truth, not the model's self-reported summary: only count the
    // form as submitted if a clickButton call matching a submit-like label
    // actually happened and its execute() didn't return an error.
    const submitted = result.toolResults.some((call) => {
        if (call.toolName !== "clickButton") return false;
        const input = call.input as { buttonText?: string };
        const output = call.output as { error?: string } | undefined;
        if (output?.error) return false;
        const buttonText = (input?.buttonText ?? "").toLowerCase();
        return DEFAULT_SUBMIT_LABELS.some((label) => buttonText.includes(label));
    });

    return {
        text: result.text,
        submitted,
        finishReason: result.finishReason,
    };
}
