import { REST, Routes, SlashCommandBuilder } from 'discord.js';
import dotenv from 'dotenv';

dotenv.config();

const commands = [
  new SlashCommandBuilder()
    .setName('startprediction')
    .setDescription('Start a bowling score prediction session')
    .addUserOption(option =>
      option
        .setName('bowler')
        .setDescription('The person bowling')
        .setRequired(true)
    ),
  
  new SlashCommandBuilder()
    .setName('endsession')
    .setDescription('End the prediction session and announce the winner')
    .addIntegerOption(option =>
      option
        .setName('score')
        .setDescription('Final bowling score (total of 3 games)')
        .setRequired(true)
        .setMinValue(0)
        .setMaxValue(900)
    )
    .addAttachmentOption(option =>
      option
        .setName('photo')
        .setDescription('Photo proof of the score')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('View the prediction leaderboard'),

  new SlashCommandBuilder()
    .setName('mystats')
    .setDescription('View your personal prediction stats'),

  new SlashCommandBuilder()
    .setName('guesses')
    .setDescription('View all guesses for the current session'),

  new SlashCommandBuilder()
    .setName('cancelsession')
    .setDescription('Cancel the current prediction session without a winner'),
];

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN!);

async function registerCommands() {
  try {
    console.log('Started refreshing application (/) commands.');

    // Register for a specific guild (faster for development)
    if (process.env.GUILD_ID) {
      await rest.put(
        Routes.applicationGuildCommands(process.env.CLIENT_ID!, process.env.GUILD_ID),
        { body: commands.map(c => c.toJSON()) }
      );
      console.log(`Successfully registered commands for guild ${process.env.GUILD_ID}`);
    } else {
      // Register globally (takes up to an hour to propagate)
      await rest.put(
        Routes.applicationCommands(process.env.CLIENT_ID!),
        { body: commands.map(c => c.toJSON()) }
      );
      console.log('Successfully registered global commands');
    }
  } catch (error) {
    console.error('Error registering commands:', error);
  }
}

registerCommands();