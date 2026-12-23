# <img src="public/logo.svg" width="40" alt=""> Lobster Brain · 龙虾脑

[中文](README.md) · **English**　｜　[Quick start](#quick-start) · [Mac dashboard](#mac-dashboard)

**Turn your phone into a remote for your Mac.** Scan a QR code to play a movie trailer on Bilibili or join a Tencent Meeting by number. Follow each task in your phone browser without installing a mobile app or setting up an API key.

![Three phone views showing the command box, verified trailer playback and a meeting request awaiting feedback](screenshots/phone.png)

*The actual phone interface with sample data. The interface and text commands are in Chinese.*

## Two things to try

| On your phone | On your Mac | What comes back |
| --- | --- | --- |
| Send `帮我找一部热门电影，放预告片` | A separate Chrome window searches Bilibili for a *Ne Zha 2* trailer and starts it muted. | Four progress steps. The app checks three consecutive playback samples before marking the task complete. |
| Send a meeting number, or enter `加入腾讯会议` to get a number field. | Tencent Meeting opens with that number. | The phone shows that the request was sent. Tap 我已入会 if you joined or 没能入会 if you couldn't. |

Local rules handle one task at a time. The movie command uses a curated title and runs a fresh Bilibili search each time. It doesn't query a live ranking. The phone reports timeouts, sign-in requirements and site verification prompts.

> **Sending a number can join a meeting immediately.** Check your default microphone and camera settings in Tencent Meeting first. Use a 9- or 10-digit number, optionally with spaces or hyphens. Handle passwords, previews and waiting rooms on the Mac. The app never reads your meeting screen. Feedback only records the outcome.

## Quick start

Use a Mac with **Node.js 20 or later**. Install Google Chrome for trailers and sign in to the Tencent Meeting desktop client for meetings. Connect the phone and Mac to the same trusted Wi-Fi network.

```sh
git clone https://github.com/xuanerxx777/lobster-brain.git
cd lobster-brain
npm ci
npm start
```

1. Open `http://127.0.0.1:4178/mac` **on the Mac**. Leave the terminal running.
2. Scan the QR code with your **phone camera**. Once you see “Mac 已连接”, tap 播放电影预告 and then 发送 to play the trailer.
3. Follow the result on your phone. Tap 返回首页 to try another task. Press `Ctrl+C` in the terminal to stop the service.

For a double-click launcher, run `chmod +x ./启动龙虾脑.command` once in the project directory. Next time, double-click `启动龙虾脑.command` to open the dashboard.

To try it on the Mac alone, use `node server.cjs --local` in place of `npm start` and open the phone preview from the dashboard. Commands in the preview still trigger real actions.

## Mac dashboard

![Mac dashboard with the pairing code hidden, sample playback results, average duration and meeting feedback](screenshots/dashboard.png)

*Sample data. Two of three playback attempts passed verification, giving a 67% success rate. Meeting feedback is counted separately.*

The dashboard summarizes the last 200 records and lists the latest 10. The playback rate covers completed attempts, including failures and timeouts. Average duration covers verified successes only. Meeting requests without feedback after five minutes are marked unconfirmed.

## Pairing and privacy

- A pairing code works once and expires after 10 minutes. A new phone replaces the previous pairing. Pair again after restarting the server. Hide the code before recording your screen.
- The phone connects to the Mac over local HTTP. Use a trusted network and keep the service off the public internet. Bilibili and Tencent Meeting still need internet access.
- The event log at `~/Library/Application Support/LobsterBrain/events.jsonl` omits original commands and full meeting numbers.

## Development

Run `npm test` to check parsing, pairing, duplicate submissions, playback verification and meeting requests. Tests do not join live meetings.

[intent.cjs](intent.cjs) parses commands, [server.cjs](server.cjs) manages pairing and task state, and [video.cjs](video.cjs) and [meeting.cjs](meeting.cjs) run the two actions.
