import type {
  RESTPatchCurrentApplicationJSONBody,
  RESTPutAPIApplicationCommandsJSONBody,
} from "discord-api-types/v10";

import { REST } from "@discordjs/rest";
import {
  ApplicationIntegrationType,
  OAuth2Scopes,
  PermissionFlagsBits,
  Routes,
} from "discord-api-types/v10";
import { z } from "zod";

import { invoiceSettingsCommand } from "../src/commands/invoice-settings/definition.ts";
import { invoiceCommand } from "../src/commands/invoice/definition.ts";
import { paymentMethodCommand } from "../src/commands/payment-method/definition.ts";

const commands: RESTPutAPIApplicationCommandsJSONBody = [
  invoiceCommand,
  invoiceSettingsCommand,
  paymentMethodCommand,
];

const botPermissions = PermissionFlagsBits.ViewChannel
  | PermissionFlagsBits.SendMessages
  | PermissionFlagsBits.SendMessagesInThreads
  | PermissionFlagsBits.ReadMessageHistory
  | PermissionFlagsBits.ManageThreads;

const applicationSettings: RESTPatchCurrentApplicationJSONBody = {
  integration_types_config: {
    [ApplicationIntegrationType.GuildInstall]: {
      oauth2_install_params: {
        scopes: [OAuth2Scopes.ApplicationsCommands, OAuth2Scopes.Bot],
        permissions: botPermissions.toString(),
      },
    },
  },
};

const environmentSchema = z.object({
  DISCORD_TOKEN: z.string().min(1),
});

const applicationSchema = z.object({ id: z.string() });

const environment = environmentSchema.parse(process.env);
const rest = new REST().setToken(environment.DISCORD_TOKEN);

const application = applicationSchema.parse(
  await rest.patch(Routes.currentApplication(), { body: applicationSettings }),
);

await rest.put(Routes.applicationCommands(application.id), { body: commands });

const commandNames = commands.map(({ name }) => name).join(", ");
console.log(`Registered global commands: ${commandNames}`);
