import type { RESTPutAPIApplicationCommandsJSONBody } from "discord-api-types/v10";

import { REST } from "@discordjs/rest";
import { Routes } from "discord-api-types/v10";
import { z } from "zod";

import { invoiceSettingsCommand } from "../src/commands/invoice-settings/definition.ts";
import { invoiceCommand } from "../src/commands/invoice/definition.ts";
import { paymentMethodCommand } from "../src/commands/payment-method/definition.ts";

const commands: RESTPutAPIApplicationCommandsJSONBody = [
  invoiceCommand,
  invoiceSettingsCommand,
  paymentMethodCommand,
];

const environmentSchema = z.object({
  DISCORD_TOKEN: z.string().min(1),
});

const applicationSchema = z.object({ id: z.string() });

const environment = environmentSchema.parse(process.env);
const rest = new REST().setToken(environment.DISCORD_TOKEN);

const application = applicationSchema.parse(
  await rest.get(Routes.currentApplication()),
);

await rest.put(Routes.applicationCommands(application.id), { body: commands });

const commandNames = commands.map(({ name }) => name).join(", ");
console.log(`Registered global commands: ${commandNames}`);
