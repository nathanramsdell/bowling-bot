import {
  Client,
  GatewayIntentBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChatInputCommandInteraction,
  ButtonInteraction,
  ModalSubmitInteraction,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
} from 'discord.js';
import dotenv from 'dotenv';
import {
  createSession,
  getActiveSession,
  updateSessionMessageId,
  endSession,
  addGuess,
  getGuessesForSession,
  getGuessCount,
  updateUserStats,
  getLeaderboard,
  getUserStats,
  initDatabase,
  hasUserGuessed,
  getBowlerStats,
} from './database/db';
import { calculateWinner } from './utils/calculateWinner';

dotenv.config();

const BOWLER_ROLE_NAME = 'Bowler'; // Role name that can manage sessions

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
});

// Check if user has permission to manage sessions
function hasPermission(interaction: ChatInputCommandInteraction): boolean {
  const member = interaction.member;
  if (!member || !('roles' in member)) return false;

  // Check for admin permissions
  if (interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    return true;
  }

  // Check for Bowler role
  const roles = member.roles;
  if ('cache' in roles) {
    return roles.cache.some(role => role.name === BOWLER_ROLE_NAME);
  }

  return false;
}

client.once('ready', () => {
  console.log(`🎳 Bowling Bot is online as ${client.user?.tag}`);
});

client.on('interactionCreate', async (interaction) => {
  try {
    // Handle slash commands
    if (interaction.isChatInputCommand()) {
      await handleCommand(interaction);
    }
    // Handle button clicks
    else if (interaction.isButton()) {
      await handleButton(interaction);
    }
    // Handle modal submissions
    else if (interaction.isModalSubmit()) {
      await handleModal(interaction);
    }
  } catch (error) {
    console.error('Error handling interaction:', error);
    
    const errorMessage = 'Something went wrong! Please try again.';
    
    if (interaction.isRepliable()) {
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp({ content: errorMessage, ephemeral: true });
      } else {
        await interaction.reply({ content: errorMessage, ephemeral: true });
      }
    }
  }
});

async function handleCommand(interaction: ChatInputCommandInteraction) {
  const { commandName } = interaction;

  switch (commandName) {
    case 'startprediction':
      await startPrediction(interaction);
      break;
    case 'endsession':
      await endPredictionSession(interaction);
      break;
    case 'leaderboard':
      await showLeaderboard(interaction);
      break;
    case 'mystats':
      await showMyStats(interaction);
      break;
    case 'guesses':
      await showGuesses(interaction);
      break;
    case 'cancelsession':
      await cancelSession(interaction);
      break;
  }
}

async function startPrediction(interaction: ChatInputCommandInteraction) {
  if (!hasPermission(interaction)) {
    await interaction.reply({
      content: `❌ You need the **${BOWLER_ROLE_NAME}** role or Administrator permissions to start a prediction.`,
      ephemeral: true,
    });
    return;
  }

  const channelId = interaction.channelId;
  if (!channelId) {
    await interaction.reply({ content: '❌ Could not determine channel.', ephemeral: true });
    return;
  }
  const existingSession = getActiveSession(channelId);

  if (existingSession) {
    await interaction.reply({
      content: `❌ There's already an active prediction for **${existingSession.bowler_name}** in this channel. End it first with \`/endsession\` or \`/cancelsession\`.`,
      ephemeral: true,
    });
    return;
  }

  const bowlerUser = interaction.options.getUser('bowler', true);
  const bowlerName = bowlerUser.displayName || bowlerUser.username;
  const bowlerMention = `<@${bowlerUser.id}>`;
  const sessionId = createSession(channelId, bowlerUser.id, bowlerName);

  // Get bowler's historical stats
  const bowlerStats = getBowlerStats(bowlerUser.id);
  
  let description = `${bowlerMention} is about to bowl 3 games!\n\n`;
  
  if (bowlerStats) {
    description += `📊 **${bowlerName}'s Track Record:**\n`;
    description += `• Sessions: ${bowlerStats.times_bowled} | Avg: ${bowlerStats.avg_score} | High: ${bowlerStats.high_score} | Low: ${bowlerStats.low_score}\n\n`;
  } else {
    description += `🆕 *First time bowling — no stats yet!*\n\n`;
  }
  
  description += `Predict their **total score** (all 3 games combined).\n`;
  description += `Perfect game = 300, so max possible is 900!\n\n`;
  description += `Click the button below to make your guess.`;

  const embed = new EmbedBuilder()
    .setTitle('🎳 Bowling Score Prediction!')
    .setDescription(description)
    .setColor(0x5865F2)
    .setFooter({ text: `Session #${sessionId} • First guess wins ties` })
    .setTimestamp();

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`guess_${sessionId}`)
      .setLabel('🎯 Make Your Guess')
      .setStyle(ButtonStyle.Primary)
  );

  const message = await interaction.reply({
    embeds: [embed],
    components: [row],
    fetchReply: true,
  });

  updateSessionMessageId(sessionId, message.id);
}

async function handleButton(interaction: ButtonInteraction) {
  const [action, sessionIdStr] = interaction.customId.split('_');

  if (action === 'guess') {
    const sessionId = parseInt(sessionIdStr);
    if (!interaction.channelId) {
      await interaction.reply({ content: '❌ Could not determine channel.', ephemeral: true });
      return;
    }
    const session = getActiveSession(interaction.channelId);

    if (!session || session.id !== sessionId) {
      await interaction.reply({
        content: '❌ This prediction session has ended.',
        ephemeral: true,
      });
      return;
    }

    // Block the bowler from guessing on themselves
    if (session.bowler_id === interaction.user.id) {
      await interaction.reply({
        content: '❌ You can\'t predict your own score! Nice try though 😏',
        ephemeral: true,
      });
      return;
    }

    // Show modal for guess input
    const modal = new ModalBuilder()
      .setCustomId(`guessmodal_${sessionId}`)
      .setTitle(`Predict ${session.bowler_name}'s Score`);

    const guessInput = new TextInputBuilder()
      .setCustomId('guess_value')
      .setLabel('Your predicted total score (0-900)')
      .setStyle(TextInputStyle.Short)
      .setPlaceholder('e.g., 550')
      .setRequired(true)
      .setMinLength(1)
      .setMaxLength(3);

    const row = new ActionRowBuilder<TextInputBuilder>().addComponents(guessInput);
    modal.addComponents(row);

    await interaction.showModal(modal);
  }
}

async function handleModal(interaction: ModalSubmitInteraction) {
  const [action, sessionIdStr] = interaction.customId.split('_');

  if (action === 'guessmodal') {
    const sessionId = parseInt(sessionIdStr);
    if (!interaction.channelId) {
      await interaction.reply({ content: '❌ Could not determine channel.', ephemeral: true });
      return;
    }
    const session = getActiveSession(interaction.channelId);

    if (!session || session.id !== sessionId) {
      await interaction.reply({
        content: '❌ This prediction session has ended.',
        ephemeral: true,
      });
      return;
    }

    const guessValue = interaction.fields.getTextInputValue('guess_value');
    const guess = parseInt(guessValue);

    if (isNaN(guess) || guess < 0 || guess > 900) {
      await interaction.reply({
        content: '❌ Please enter a valid number between 0 and 900.',
        ephemeral: true,
      });
      return;
    }

    const success = addGuess(
      sessionId,
      interaction.user.id,
      interaction.user.username,
      guess
    );

    if (!success) {
      await interaction.reply({
        content: '❌ You\'ve already made a guess for this session!',
        ephemeral: true,
      });
      return;
    }

    const guessCount = getGuessCount(sessionId);

    await interaction.reply({
      content: `✅ Your guess of **${guess}** has been recorded! You're guess #${guessCount}.`,
      ephemeral: true,
    });
  }
}

async function endPredictionSession(interaction: ChatInputCommandInteraction) {
  if (!hasPermission(interaction)) {
    await interaction.reply({
      content: `❌ You need the **${BOWLER_ROLE_NAME}** role or Administrator permissions to end a prediction.`,
      ephemeral: true,
    });
    return;
  }

  if (!interaction.channelId) {
    await interaction.reply({ content: '❌ Could not determine channel.', ephemeral: true });
    return;
  }
  const session = getActiveSession(interaction.channelId);

  if (!session) {
    await interaction.reply({
      content: '❌ No active prediction session in this channel.',
      ephemeral: true,
    });
    return;
  }

  const finalScore = interaction.options.getInteger('score', true);
  const photo = interaction.options.getAttachment('photo');

  const guesses = getGuessesForSession(session.id);
  const result = calculateWinner(guesses, finalScore);

  // Update stats for all participants
  for (const r of result.allResults) {
    const won = result.winner?.user_id === r.userId;
    updateUserStats(r.userId, r.username, r.difference, won);
  }

  // End the session
  endSession(session.id, finalScore, result.winner?.user_id || null);

  // Build results embed
  const embed = new EmbedBuilder()
    .setTitle('🎳 Prediction Results!')
    .setColor(result.winner ? 0x57F287 : 0xED4245)
    .setTimestamp();

  if (result.winner) {
    embed.setDescription(
      `**${session.bowler_name}** scored **${finalScore}** points!\n\n` +
      `🏆 **Winner: <@${result.winner.user_id}>**\n` +
      `Guessed: **${result.winner.guess}** (off by ${result.difference})`
    );
  } else {
    embed.setDescription(
      `**${session.bowler_name}** scored **${finalScore}** points!\n\n` +
      `😢 No guesses were made this session.`
    );
  }

  // Add top guesses field
  if (result.allResults.length > 0) {
    const topGuesses = result.allResults
      .slice(0, 10)
      .map((r, i) => {
        const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;
        return `${medal} **${r.username}**: ${r.guess} (off by ${r.difference})`;
      })
      .join('\n');

    embed.addFields({
      name: `All Guesses (${result.allResults.length} total)`,
      value: topGuesses,
    });
  }

  if (photo) {
    embed.setImage(photo.url);
  }

  await interaction.reply({ embeds: [embed] });
}

async function showLeaderboard(interaction: ChatInputCommandInteraction) {
  const leaderboard = getLeaderboard(10);

  if (leaderboard.length === 0) {
    await interaction.reply({
      content: '📊 No stats yet! Start a prediction to get on the board.',
      ephemeral: true,
    });
    return;
  }

  const embed = new EmbedBuilder()
    .setTitle('🏆 Prediction Leaderboard')
    .setColor(0xF1C40F)
    .setTimestamp();

  const rows = leaderboard.map((user, i) => {
    const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;
    return `${medal} **${user.username}**\n` +
      `   Wins: ${user.wins}/${user.total_guesses} (${user.win_rate}%) • Avg off by: ${user.avg_difference}`;
  });

  embed.setDescription(rows.join('\n\n'));

  await interaction.reply({ embeds: [embed], ephemeral: true });
}

async function showMyStats(interaction: ChatInputCommandInteraction) {
  const stats = getUserStats(interaction.user.id);

  if (!stats) {
    await interaction.reply({
      content: '📊 You haven\'t made any predictions yet!',
      ephemeral: true,
    });
    return;
  }

  const embed = new EmbedBuilder()
    .setTitle(`📊 ${interaction.user.username}'s Stats`)
    .setColor(0x5865F2)
    .addFields(
      { name: 'Total Guesses', value: stats.total_guesses.toString(), inline: true },
      { name: 'Wins', value: stats.wins.toString(), inline: true },
      { name: 'Win Rate', value: `${stats.win_rate}%`, inline: true },
      { name: 'Avg Difference', value: stats.avg_difference?.toString() || 'N/A', inline: true }
    )
    .setTimestamp();

  await interaction.reply({ embeds: [embed], ephemeral: true });
}

async function showGuesses(interaction: ChatInputCommandInteraction) {
  if (!interaction.channelId) {
    await interaction.reply({ content: '❌ Could not determine channel.', ephemeral: true });
    return;
  }
  const session = getActiveSession(interaction.channelId);

  if (!session) {
    await interaction.reply({
      content: '❌ No active prediction session in this channel.',
      ephemeral: true,
    });
    return;
  }

  // Check if user has guessed (or is the bowler)
  const userHasGuessed = hasUserGuessed(session.id, interaction.user.id);
  const isBowler = session.bowler_id === interaction.user.id;
  
  if (!userHasGuessed && !isBowler) {
    await interaction.reply({
      content: '❌ You need to make a guess first before you can see other guesses!',
      ephemeral: true,
    });
    return;
  }

  const guesses = getGuessesForSession(session.id);

  if (guesses.length === 0) {
    await interaction.reply({
      content: '📝 No guesses yet for this session!',
      ephemeral: true,
    });
    return;
  }

  const embed = new EmbedBuilder()
    .setTitle(`📝 Current Guesses for ${session.bowler_name}`)
    .setColor(0x5865F2)
    .setDescription(
      guesses
        .map((g, i) => `${i + 1}. **${g.username}**: ${g.guess}`)
        .join('\n')
    )
    .setFooter({ text: `${guesses.length} guess${guesses.length === 1 ? '' : 'es'} total` })
    .setTimestamp();

  await interaction.reply({ embeds: [embed], ephemeral: true });
}

async function cancelSession(interaction: ChatInputCommandInteraction) {
  if (!hasPermission(interaction)) {
    await interaction.reply({
      content: `❌ You need the **${BOWLER_ROLE_NAME}** role or Administrator permissions to cancel a prediction.`,
      ephemeral: true,
    });
    return;
  }

  if (!interaction.channelId) {
    await interaction.reply({ content: '❌ Could not determine channel.', ephemeral: true });
    return;
  }
  const session = getActiveSession(interaction.channelId);

  if (!session) {
    await interaction.reply({
      content: '❌ No active prediction session in this channel.',
      ephemeral: true,
    });
    return;
  }

  endSession(session.id, 0, null);

  await interaction.reply({
    content: `🚫 Prediction session for **${session.bowler_name}** has been cancelled. No stats were recorded.`,
  });
}

// Command definitions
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

// Initialize database, register commands, and login
async function start() {
  console.log('Initializing database...');
  await initDatabase();
  console.log('Database ready!');

  // Register global commands
  console.log('Registering global commands...');
  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN!);
  try {
    await rest.put(
      Routes.applicationCommands(process.env.CLIENT_ID!),
      { body: commands.map(c => c.toJSON()) }
    );
    console.log('Global commands registered!');
  } catch (error) {
    console.error('Failed to register commands:', error);
  }

  await client.login(process.env.DISCORD_TOKEN);
}

start().catch(console.error);