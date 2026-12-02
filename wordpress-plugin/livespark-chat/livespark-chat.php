<?php
/**
 * Plugin Name: LiveSpark Chat
 * Plugin URI: https://github.com/dusancv22/livespark
 * Description: Real-time customer engagement platform with live chat for WordPress. Self-hostable, cost-effective solution powered by Supabase.
 * Version: 1.0.0
 * Author: Dusan Cvetković
 * Author URI: https://github.com/dusancv22
 * License: MIT
 * License URI: https://opensource.org/licenses/MIT
 * Text Domain: livespark-chat
 * Domain Path: /languages
 * Requires at least: 5.0
 * Tested up to: 6.4
 * Requires PHP: 7.2
 * Network: false
 *
 * @package LiveSparkChat
 */

// Prevent direct access
if (!defined('ABSPATH')) {
    exit;
}

// Define plugin constants
define('LIVESPARK_CHAT_VERSION', '1.0.0');
define('LIVESPARK_CHAT_PLUGIN_URL', plugin_dir_url(__FILE__));
define('LIVESPARK_CHAT_PLUGIN_PATH', plugin_dir_path(__FILE__));
define('LIVESPARK_CHAT_PLUGIN_BASENAME', plugin_basename(__FILE__));

/**
 * Main LiveSpark Chat Plugin Class
 */
class LiveSparkChat {
    
    /**
     * Single instance of the plugin
     */
    private static $instance = null;
    
    /**
     * Admin instance
     */
    public $admin;
    
    /**
     * Widget instance
     */
    public $widget;
    
    /**
     * API instance
     */
    public $api;
    
    /**
     * Get single instance of the plugin
     */
    public static function getInstance() {
        if (self::$instance === null) {
            self::$instance = new self();
        }
        return self::$instance;
    }
    
    /**
     * Constructor
     */
    private function __construct() {
        add_action('plugins_loaded', array($this, 'init'));
        register_activation_hook(__FILE__, array($this, 'activate'));
        register_deactivation_hook(__FILE__, array($this, 'deactivate'));
        register_uninstall_hook(__FILE__, array('LiveSparkChat', 'uninstall'));
    }
    
    /**
     * Initialize the plugin
     */
    public function init() {
        // Load text domain for internationalization
        load_plugin_textdomain('livespark-chat', false, dirname(LIVESPARK_CHAT_PLUGIN_BASENAME) . '/languages');
        
        // Load required files
        $this->load_dependencies();
        
        // Initialize components
        $this->admin = new LiveSpark_Admin();
        $this->widget = new LiveSpark_Widget();
        $this->api = new LiveSpark_API();
        
        // Add shortcode support
        add_shortcode('livespark_chat', array($this->widget, 'shortcode'));
        
        // Add plugin action links
        add_filter('plugin_action_links_' . LIVESPARK_CHAT_PLUGIN_BASENAME, array($this, 'plugin_action_links'));
    }
    
    /**
     * Load plugin dependencies
     */
    private function load_dependencies() {
        require_once LIVESPARK_CHAT_PLUGIN_PATH . 'includes/class-livespark-admin.php';
        require_once LIVESPARK_CHAT_PLUGIN_PATH . 'includes/class-livespark-widget.php';
        require_once LIVESPARK_CHAT_PLUGIN_PATH . 'includes/class-livespark-api.php';
    }
    
    /**
     * Plugin activation
     */
    public function activate() {
        // Create default options
        $default_options = array(
            'enabled' => false,
            'supabase_url' => '',
            'supabase_anon_key' => '',
            'website_id' => '',
            'position' => 'bottom-right',
            'primary_color' => '#3B82F6',
            'cdn_url' => 'https://cdn.jsdelivr.net/npm/livespark-widget@latest/dist/widget.min.js',
            'exclude_pages' => array(),
            'customer_data' => true,
            'show_on_mobile' => true
        );
        
        add_option('livespark_chat_options', $default_options);
        
        // Create database tables if needed
        $this->create_tables();
        
        // Set version option
        add_option('livespark_chat_version', LIVESPARK_CHAT_VERSION);
    }
    
    /**
     * Plugin deactivation
     */
    public function deactivate() {
        // Clean up any scheduled events
        wp_clear_scheduled_hook('livespark_chat_cleanup');
    }
    
    /**
     * Plugin uninstall
     */
    public static function uninstall() {
        // Remove plugin options
        delete_option('livespark_chat_options');
        delete_option('livespark_chat_version');
        
        // Remove any custom tables if created
        // Note: Be careful with this in production
        global $wpdb;
        // $wpdb->query("DROP TABLE IF EXISTS {$wpdb->prefix}livespark_sessions");
    }
    
    /**
     * Create database tables
     */
    private function create_tables() {
        global $wpdb;
        
        require_once(ABSPATH . 'wp-admin/includes/upgrade.php');
        
        // Example table for storing chat sessions locally (optional)
        $table_name = $wpdb->prefix . 'livespark_sessions';
        
        $charset_collate = $wpdb->get_charset_collate();
        
        $sql = "CREATE TABLE $table_name (
            id mediumint(9) NOT NULL AUTO_INCREMENT,
            session_id varchar(255) NOT NULL,
            visitor_id varchar(255),
            page_url text,
            user_agent text,
            ip_address varchar(45),
            created_at datetime DEFAULT CURRENT_TIMESTAMP,
            updated_at datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY session_id (session_id)
        ) $charset_collate;";
        
        dbDelta($sql);
    }
    
    /**
     * Add plugin action links
     */
    public function plugin_action_links($links) {
        $settings_link = '<a href="' . admin_url('options-general.php?page=livespark-chat') . '">' . __('Settings', 'livespark-chat') . '</a>';
        array_unshift($links, $settings_link);
        return $links;
    }
}

// Initialize the plugin
function livespark_chat() {
    return LiveSparkChat::getInstance();
}

// Start the plugin
livespark_chat();