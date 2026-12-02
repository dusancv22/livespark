=== LiveSpark Chat ===
Contributors: livesparkteam
Tags: live chat, customer support, real-time, chat widget, customer service, help desk, messaging
Requires at least: 5.0
Tested up to: 6.4
Stable tag: 1.0.0
Requires PHP: 7.2
License: MIT
License URI: https://opensource.org/licenses/MIT

Real-time customer engagement platform with live chat for WordPress. Self-hostable, cost-effective solution powered by Supabase.

== Description ==

LiveSpark Chat is a modern, real-time customer engagement platform designed specifically for WordPress websites. Unlike expensive third-party solutions, LiveSpark provides a self-hostable, cost-effective alternative that gives you complete control over your customer data and chat experience.

### Key Features

* **Real-time messaging** - Instant communication between visitors and agents
* **Self-hostable** - Complete control over your data and infrastructure  
* **WordPress optimized** - Seamless integration with WordPress themes and plugins
* **Lightweight widget** - Less than 50KB, optimized for performance
* **Mobile responsive** - Perfect experience on all devices
* **Customizable design** - Match your brand colors and positioning
* **Agent dashboard** - Modern interface for managing conversations
* **Customer context** - Automatic integration with WordPress user data
* **Offline messages** - Capture leads even when agents are unavailable
* **Multiple websites** - Manage multiple WordPress sites from one dashboard

### Cost-Effective Solution

LiveSpark is designed to cost only $25-50/month to operate on Supabase Pro, making it significantly more affordable than traditional live chat services that can cost $100+ per month.

### Technical Highlights

* **Modern architecture** - Built with React, TypeScript, and Supabase
* **Real-time WebSockets** - Powered by Supabase Realtime
* **Security first** - Row-level security, input sanitization, rate limiting
* **Performance optimized** - CDN distribution, async loading, minimal impact
* **Developer friendly** - Open source, well-documented, extensible

### Perfect For

* Small to medium businesses
* WordPress agencies
* E-commerce stores
* SaaS companies
* Consultants and freelancers
* Anyone needing affordable live chat

### Requirements

* WordPress 5.0 or higher
* PHP 7.2 or higher
* A Supabase account (free tier available)
* Modern web browser for the agent dashboard

== Installation ==

### Automatic Installation

1. Go to your WordPress admin dashboard
2. Navigate to Plugins → Add New
3. Search for "LiveSpark Chat"
4. Click "Install Now" and then "Activate"
5. Go to Settings → LiveSpark Chat to configure

### Manual Installation

1. Download the plugin ZIP file
2. Go to Plugins → Add New → Upload Plugin
3. Choose the ZIP file and click "Install Now"
4. Activate the plugin
5. Go to Settings → LiveSpark Chat to configure

### Setup Process

1. **Create Supabase Project**
   - Sign up at [supabase.com](https://supabase.com)
   - Create a new project
   - Note your project URL and anon key

2. **Deploy Database Schema**
   - Use the provided SQL schema from the LiveSpark repository
   - Run the migration files in your Supabase SQL editor

3. **Configure Plugin**
   - Enter your Supabase URL and anon key
   - Generate or enter a website ID
   - Customize appearance and positioning
   - Enable the chat widget

4. **Set Up Agent Dashboard**
   - Deploy the LiveSpark dashboard (React app)
   - Create agent accounts in Supabase
   - Start receiving and responding to chats

== Frequently Asked Questions ==

= Do I need a Supabase account? =

Yes, LiveSpark uses Supabase as its backend database and real-time infrastructure. Supabase offers a generous free tier, and paid plans start at $25/month.

= How much does it cost to operate? =

The operational cost depends on your traffic, but most small to medium websites will fall within Supabase's $25-50/month Pro plan limits. This includes:
- 500 concurrent real-time connections
- 5GB database storage
- 250GB bandwidth

= Is this better than LiveChat, Intercom, or Zendesk Chat? =

LiveSpark offers several advantages:
- **Cost**: $25-50/month vs $100+ for traditional solutions
- **Data ownership**: Your data stays in your Supabase instance
- **Customization**: Full access to source code
- **WordPress integration**: Built specifically for WordPress
- **Performance**: Lightweight widget (<50KB) won't slow your site

= Can I customize the chat widget appearance? =

Yes! You can customize:
- Primary brand color
- Widget position (bottom-right or bottom-left)
- Show/hide on mobile devices
- Exclude specific pages
- Custom CSS (for advanced users)

= Does it work with page builders? =

Yes, LiveSpark works with all major page builders including:
- Elementor
- Beaver Builder
- Divi
- Gutenberg
- Visual Composer

= Can I use it on multiple websites? =

Yes, you can manage multiple WordPress websites from a single LiveSpark dashboard. Each website gets its own unique ID and configuration.

= What about GDPR compliance? =

Since you control the data through your own Supabase instance, GDPR compliance is simplified. You can:
- Store data in EU regions
- Implement data retention policies
- Provide data exports and deletions
- Full audit trails

= Is there a shortcode? =

Yes, you can use `[livespark_chat]` to display the chat widget in specific locations. The widget will also automatically appear on all pages unless disabled.

= Does it capture offline messages? =

Yes, when agents are offline, visitor messages are stored and agents are notified when they return online.

= Can visitors chat without registering? =

Yes, visitors can start chatting immediately without any registration. If they're logged into WordPress, their information is automatically included for context.

== Screenshots ==

1. **Admin Settings Panel** - Easy configuration of Supabase connection and widget appearance
2. **Chat Widget Closed** - Minimalist button that doesn't interfere with your design
3. **Chat Widget Open** - Clean, modern chat interface for visitors
4. **Agent Dashboard** - Professional interface for managing conversations
5. **Mobile Experience** - Responsive design that works perfectly on mobile devices
6. **Conversation List** - Overview of all active and past conversations
7. **Customer Context** - Automatic WordPress user information integration

== Changelog ==

= 1.0.0 =
* Initial release
* Real-time chat widget integration
* WordPress admin settings panel
* Supabase backend connectivity
* Mobile responsive design
* Shortcode support
* Customer data integration
* Security features (nonce verification, sanitization)
* Performance optimizations
* Internationalization support

== Upgrade Notice ==

= 1.0.0 =
Initial release of LiveSpark Chat. A modern, self-hostable alternative to expensive live chat services.

== Technical Details ==

### Widget Performance

The LiveSpark chat widget is optimized for performance:
- **Bundle size**: Less than 50KB compressed
- **Load time**: Under 100ms
- **Memory usage**: Less than 10MB
- **Async loading**: Won't block page rendering

### Security Features

- **Input sanitization**: All user input is sanitized and validated
- **Rate limiting**: Prevents spam and abuse
- **CORS protection**: Proper cross-origin resource sharing
- **SQL injection prevention**: Parameterized queries and ORM
- **XSS protection**: Content Security Policy headers

### Browser Support

- Chrome 60+
- Firefox 60+
- Safari 12+
- Edge 79+
- Mobile browsers (iOS Safari, Chrome Mobile)

### API Endpoints

The plugin creates REST API endpoints for:
- `/wp-json/livespark/v1/session` - Initialize chat session
- `/wp-json/livespark/v1/webhook` - Receive Supabase webhooks
- `/wp-json/livespark/v1/test` - Test connection

== Support ==

For support, feature requests, and bug reports:

* **Documentation**: [GitHub Repository](https://github.com/dusancv22/livespark)
* **Issues**: [GitHub Issues](https://github.com/dusancv22/livespark/issues)

== Contributing ==

LiveSpark is open source! Contributions are welcome:

* **Source Code**: [GitHub](https://github.com/dusancv22/livespark)
* **License**: MIT

== Privacy Policy ==

LiveSpark respects user privacy:

* **Data Collection**: Only collects data necessary for chat functionality
* **Data Storage**: Stored in your own Supabase instance
* **Data Sharing**: No data shared with third parties
* **Data Retention**: You control retention policies
* **GDPR Compliant**: Built with GDPR compliance in mind

== Third-Party Services ==

This plugin integrates with:

* **Supabase** ([supabase.com](https://supabase.com)) - Backend database and real-time services
  - Privacy Policy: https://supabase.com/privacy
  - Terms of Service: https://supabase.com/terms
  
* **jsDelivr CDN** ([jsdelivr.com](https://jsdelivr.com)) - Widget delivery (configurable)
  - Privacy Policy: https://www.jsdelivr.com/privacy-policy-jsdelivr-net