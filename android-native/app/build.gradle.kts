import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.serialization")
    id("org.jetbrains.kotlin.plugin.compose")
}

if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

android {
    namespace = "com.hayame.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.hayame.app"
        minSdk = 26
        targetSdk = 35
        versionCode = 7
        versionName = "2.6"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables {
            useSupportLibrary = true
        }

        val apiBase = (project.findProperty("HAYAME_API_BASE_URL") as String?)?.trim()
            ?: "https://www.hayamegh.com"
        val supabaseUrl = (project.findProperty("HAYAME_SUPABASE_URL") as String?)?.trim()
            ?: "https://osvjxsbsuixfsgadzxzo.supabase.co"
        val supabaseAnonKey = (project.findProperty("HAYAME_SUPABASE_ANON_KEY") as String?)?.trim()
            ?: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9zdmp4c2JzdWl4ZnNnYWR6eHpvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY3ODEwMjAsImV4cCI6MjA4MjM1NzAyMH0.C-S46gCdGSD4Bm7JZoACyMmb9hh3Mk7joGdTtEh50kc"
        val supabaseAvatarBucket = (project.findProperty("HAYAME_SUPABASE_AVATAR_BUCKET") as String?)?.trim()
            ?: ""
        val supabaseStorageBucket = (project.findProperty("HAYAME_SUPABASE_STORAGE_BUCKET") as String?)?.trim() ?: "car-photos"
        val supabaseHostIdBucket = (project.findProperty("HAYAME_SUPABASE_HOST_ID_BUCKET") as String?)?.trim() ?: "host-ids"

        buildConfigField("String", "API_BASE_URL", "\"$apiBase\"")
        buildConfigField("String", "SUPABASE_URL", "\"$supabaseUrl\"")
        buildConfigField("String", "SUPABASE_ANON_KEY", "\"$supabaseAnonKey\"")
        buildConfigField("String", "SUPABASE_AVATAR_BUCKET", "\"$supabaseAvatarBucket\"")
        buildConfigField("String", "SUPABASE_STORAGE_BUCKET", "\"$supabaseStorageBucket\"")
        buildConfigField("String", "SUPABASE_HOST_ID_BUCKET", "\"$supabaseHostIdBucket\"")

        // Google Maps (car location maps). The key lives outside the repository:
        // HAYAME_GOOGLE_MAPS_API_KEY in android-native/local.properties (git-ignored)
        // or passed with -P. Without one the app builds fine and simply shows no maps.
        val localProps = Properties().apply {
            val file = rootProject.file("local.properties")
            if (file.exists()) file.inputStream().use { load(it) }
        }
        val mapsApiKey = ((project.findProperty("HAYAME_GOOGLE_MAPS_API_KEY") as String?)
            ?: localProps.getProperty("HAYAME_GOOGLE_MAPS_API_KEY"))?.trim().orEmpty()
        manifestPlaceholders["MAPS_API_KEY"] = mapsApiKey
        buildConfigField("String", "MAPS_API_KEY", "\"$mapsApiKey\"")
    }

    // Release signing. The key and its passwords live outside the repository;
    // android-native/keystore.properties (git-ignored) points at them. Without
    // that file the release build is left unsigned rather than failing.
    val keystoreProps = Properties().apply {
        val file = rootProject.file("keystore.properties")
        if (file.exists()) file.inputStream().use { load(it) }
    }
    signingConfigs {
        if (keystoreProps.getProperty("storeFile") != null) {
            create("release") {
                storeFile = file(keystoreProps.getProperty("storeFile"))
                storePassword = keystoreProps.getProperty("storePassword")
                keyAlias = keystoreProps.getProperty("keyAlias")
                keyPassword = keystoreProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.findByName("release")
            // -PHAYAME_NO_MINIFY builds a release without code shrinking, for a
            // build that has not yet been run through a minified test pass.
            val shrink = !project.hasProperty("HAYAME_NO_MINIFY")
            isMinifyEnabled = shrink
            isShrinkResources = shrink
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

kotlin {
    jvmToolchain(17)
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2025.01.01")
    implementation(composeBom)
    androidTestImplementation(composeBom)

    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.13.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.navigation:navigation-compose:2.8.8")
    implementation("androidx.datastore:datastore-preferences:1.1.1")

    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")

    implementation("io.coil-kt:coil-compose:2.7.0")

    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")

    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("com.squareup.okhttp3:logging-interceptor:4.12.0")
    implementation("com.squareup.retrofit2:retrofit:2.11.0")
    implementation("com.squareup.retrofit2:converter-kotlinx-serialization:2.11.0")

    implementation("androidx.browser:browser:1.8.0")

    implementation("com.google.firebase:firebase-messaging-ktx:24.1.0")
    implementation("com.google.android.gms:play-services-location:21.3.0")
    implementation("com.google.maps.android:maps-compose:6.4.1")

    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.6.1")
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    debugImplementation("androidx.compose.ui:ui-tooling")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}
